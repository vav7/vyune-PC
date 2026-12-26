use std::io::{self, Read, Seek, SeekFrom};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use futures_util::StreamExt;
use reqwest::Client;
use rtrb::{Producer, RingBuffer};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::{FormatOptions, SeekMode, SeekTo};
use symphonia::core::io::{MediaSource, MediaSourceStream};
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;
use tauri::{AppHandle, Emitter};

use crate::models::PlaybackState;

// 32 KB prebuffer starts playback almost immediately while remaining chunks stream ahead
const INITIAL_PREBUFFER_BYTES: usize = 32 * 1024;
const GOOG_CHUNK_SIZE: u64 = 512 * 1024;

struct SharedBuffer {
    data: Vec<u8>,
    total_len: Option<u64>,
    finished: bool,
    failed: Option<String>,
    aborted: bool,
}

struct SharedStream {
    inner: Mutex<SharedBuffer>,
    cvar: Condvar,
}

impl SharedStream {
    fn new(total_len: Option<u64>) -> Arc<Self> {
        let cap = total_len.map(|n| n.min(256 * 1024) as usize).unwrap_or(256 * 1024);
        Arc::new(Self {
            inner: Mutex::new(SharedBuffer {
                data: Vec::with_capacity(cap),
                total_len,
                finished: false,
                failed: None,
                aborted: false,
            }),
            cvar: Condvar::new(),
        })
    }

    fn abort(&self) {
        if let Ok(mut g) = self.inner.lock() {
            g.aborted = true;
            self.cvar.notify_all();
        }
    }

    fn wait_for_bytes(&self, target: usize) -> Result<(), String> {
        let mut g = self.inner.lock().map_err(|_| "lock poisoned".to_string())?;
        while g.data.len() < target && !g.finished && !g.aborted && g.failed.is_none() {
            let (ng, _) = self
                .cvar
                .wait_timeout(g, Duration::from_millis(120))
                .map_err(|_| "wait error".to_string())?;
            g = ng;
        }
        if let Some(ref e) = g.failed {
            return Err(e.clone());
        }
        if g.aborted {
            return Err("aborted".to_string());
        }
        Ok(())
    }
}

struct StreamReader {
    shared: Arc<SharedStream>,
    pos: u64,
}

impl Read for StreamReader {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let mut g = self
            .shared
            .inner
            .lock()
            .map_err(|_| io::Error::new(io::ErrorKind::Other, "lock poisoned"))?;

        loop {
            if g.aborted {
                return Err(io::Error::new(io::ErrorKind::Interrupted, "aborted"));
            }
            let pos_usize = self.pos as usize;
            if pos_usize < g.data.len() {
                let avail = &g.data[pos_usize..];
                let n = avail.len().min(buf.len());
                buf[..n].copy_from_slice(&avail[..n]);
                self.pos += n as u64;
                return Ok(n);
            }
            if g.finished {
                return Ok(0);
            }
            if let Some(ref err) = g.failed {
                return Err(io::Error::new(io::ErrorKind::Other, err.clone()));
            }
            let (ng, _) = self
                .shared
                .cvar
                .wait_timeout(g, Duration::from_millis(120))
                .map_err(|_| io::Error::new(io::ErrorKind::Other, "wait error"))?;
            g = ng;
        }
    }
}

impl Seek for StreamReader {
    fn seek(&mut self, style: SeekFrom) -> io::Result<u64> {
        let g = self
            .shared
            .inner
            .lock()
            .map_err(|_| io::Error::new(io::ErrorKind::Other, "lock poisoned"))?;
        let base_len = g.total_len.unwrap_or(g.data.len() as u64) as i64;
        let next = match style {
            SeekFrom::Start(n) => n as i64,
            SeekFrom::Current(delta) => self.pos as i64 + delta,
            SeekFrom::End(delta) => base_len + delta,
        };
        if next < 0 {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "negative seek"));
        }
        self.pos = next as u64;
        Ok(self.pos)
    }
}

impl MediaSource for StreamReader {
    fn is_seekable(&self) -> bool {
        true
    }

    fn byte_len(&self) -> Option<u64> {
        let g = self.shared.inner.lock().ok()?;
        g.total_len
            .or_else(|| if g.finished { Some(g.data.len() as u64) } else { None })
    }
}

struct DecodeJob {
    track_id: String,
    url: String,
    duration_hint: f64,
    shared: Arc<SharedStream>,
    stop_flag: Arc<AtomicBool>,
    seek_req_ms: Arc<AtomicU64>,
    position_ms: Arc<AtomicU64>,
}

enum ControlMsg {
    Load {
        track_id: String,
        url: String,
        user_agent: Option<String>,
        content_length: Option<u64>,
        duration_hint: f64,
    },
    Pause,
    Resume,
    Seek(f64),
    Stop,
}

struct ActiveHandle {
    track_id: String,
    duration_sec: f64,
    shared: Arc<SharedStream>,
    stop_flag: Arc<AtomicBool>,
    seek_req_ms: Arc<AtomicU64>,
    position_ms: Arc<AtomicU64>,
}

impl ActiveHandle {
    fn cancel(&self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        self.shared.abort();
    }
}

pub struct AudioEngine {
    tx: mpsc::Sender<ControlMsg>,
    volume_bits: Arc<AtomicU32>,
    state: Arc<Mutex<PlaybackState>>,
}

impl AudioEngine {
    pub fn new(app: AppHandle, client: Client) -> Self {
        let (tx, rx) = mpsc::channel::<ControlMsg>();
        let volume_bits = Arc::new(AtomicU32::new(0.85_f32.to_bits()));
        let state = Arc::new(Mutex::new(PlaybackState {
            track_id: None,
            status: "idle".to_string(),
            position_sec: 0.0,
            duration_sec: 0.0,
            volume: 0.85,
            error: None,
        }));

        let vol_clone = Arc::clone(&volume_bits);
        let state_clone = Arc::clone(&state);

        thread::Builder::new()
            .name("vyune-audio-ctrl".to_string())
            .spawn(move || {
                audio_supervisor(app, client, rx, vol_clone, state_clone);
            })
            .expect("failed to spawn audio supervisor thread");

        Self {
            tx,
            volume_bits,
            state,
        }
    }

    pub fn load_and_play(
        &self,
        track_id: String,
        url: String,
        user_agent: Option<String>,
        content_length: Option<u64>,
        duration_hint: f64,
    ) {
        let _ = self.tx.send(ControlMsg::Load {
            track_id,
            url,
            user_agent,
            content_length,
            duration_hint,
        });
    }

    pub fn pause(&self) {
        let _ = self.tx.send(ControlMsg::Pause);
    }

    pub fn resume(&self) {
        let _ = self.tx.send(ControlMsg::Resume);
    }

    pub fn seek(&self, seconds: f64) {
        let _ = self.tx.send(ControlMsg::Seek(seconds.max(0.0)));
    }

    pub fn stop(&self) {
        let _ = self.tx.send(ControlMsg::Stop);
    }

    pub fn set_volume(&self, volume: f32) {
        let v = volume.clamp(0.0, 1.0);
        self.volume_bits.store(v.to_bits(), Ordering::Relaxed);
        if let Ok(mut s) = self.state.lock() {
            s.volume = v;
        }
    }

    pub fn get_state(&self) -> PlaybackState {
        self.state
            .lock()
            .map(|s| s.clone())
            .unwrap_or(PlaybackState {
                track_id: None,
                status: "idle".to_string(),
                position_sec: 0.0,
                duration_sec: 0.0,
                volume: 0.85,
                error: None,
            })
    }
}

fn emit_state(app: &AppHandle, state: &Arc<Mutex<PlaybackState>>) {
    if let Ok(s) = state.lock() {
        let _ = app.emit("playback:state", s.clone());
    }
}

fn spawn_downloader(
    client: Client,
    url: String,
    user_agent: String,
    content_length: Option<u64>,
    shared: Arc<SharedStream>,
    stop_flag: Arc<AtomicBool>,
) {
    let is_googlevideo = url.contains("googlevideo.com");
    tauri::async_runtime::spawn(async move {
        if is_googlevideo {
            let mut offset: u64 = 0;
            let mut total_opt: Option<u64> = content_length;

            while !stop_flag.load(Ordering::Relaxed) {
                let end = match total_opt {
                    Some(total) if offset >= total => break,
                    Some(total) => (offset + GOOG_CHUNK_SIZE - 1).min(total - 1),
                    None => offset + GOOG_CHUNK_SIZE - 1,
                };

                let res = client
                    .get(&url)
                    .header("User-Agent", &user_agent)
                    .header("Range", format!("bytes={offset}-{end}"))
                    .timeout(Duration::from_secs(20))
                    .send()
                    .await;

                let resp = match res {
                    Ok(r) if r.status().is_success() || r.status().as_u16() == 206 => r,
                    Ok(r) => {
                        if let Ok(mut g) = shared.inner.lock() {
                            if g.data.is_empty() {
                                g.failed = Some(format!("HTTP {}", r.status()));
                            }
                            g.finished = true;
                            shared.cvar.notify_all();
                        }
                        return;
                    }
                    Err(e) => {
                        if let Ok(mut g) = shared.inner.lock() {
                            if g.data.is_empty() {
                                g.failed = Some(e.to_string());
                            }
                            g.finished = true;
                            shared.cvar.notify_all();
                        }
                        return;
                    }
                };

                if total_opt.is_none() {
                    if let Some(cr) = resp
                        .headers()
                        .get("content-range")
                        .and_then(|v| v.to_str().ok())
                    {
                        if let Some(tot) = cr
                            .rsplit('/')
                            .next()
                            .and_then(|s| s.trim().parse::<u64>().ok())
                        {
                            total_opt = Some(tot);
                            if let Ok(mut g) = shared.inner.lock() {
                                g.total_len = Some(tot);
                                g.data.reserve(tot.min(18 * 1024 * 1024) as usize);
                            }
                        }
                    }
                }

                let mut got_any = false;
                let mut stream = resp.bytes_stream();
                while let Some(chunk) = stream.next().await {
                    if stop_flag.load(Ordering::Relaxed) {
                        return;
                    }
                    match chunk {
                        Ok(bytes) if !bytes.is_empty() => {
                            got_any = true;
                            offset += bytes.len() as u64;
                            if let Ok(mut g) = shared.inner.lock() {
                                if g.aborted {
                                    return;
                                }
                                g.data.extend_from_slice(&bytes);
                                shared.cvar.notify_all();
                            }
                        }
                        Ok(_) => {}
                        Err(e) => {
                            if let Ok(mut g) = shared.inner.lock() {
                                if g.data.is_empty() {
                                    g.failed = Some(e.to_string());
                                }
                                g.finished = true;
                                shared.cvar.notify_all();
                            }
                            return;
                        }
                    }
                }

                if !got_any {
                    break;
                }
                if let Some(total) = total_opt {
                    if offset >= total {
                        break;
                    }
                }
            }

            if let Ok(mut g) = shared.inner.lock() {
                g.finished = true;
                shared.cvar.notify_all();
            }
            return;
        }

        // Standard progressive HTTP stream (JioSaavn 320 kbps AAC / Akamai CDN)
        let res = client
            .get(&url)
            .header("User-Agent", &user_agent)
            .timeout(Duration::from_secs(120))
            .send()
            .await;

        let resp = match res {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => {
                if let Ok(mut g) = shared.inner.lock() {
                    g.failed = Some(format!("HTTP {}", r.status()));
                    shared.cvar.notify_all();
                }
                return;
            }
            Err(e) => {
                if let Ok(mut g) = shared.inner.lock() {
                    g.failed = Some(e.to_string());
                    shared.cvar.notify_all();
                }
                return;
            }
        };

        if let Some(len) = resp.content_length() {
            if let Ok(mut g) = shared.inner.lock() {
                g.total_len = Some(len);
                g.data.reserve(len.min(18 * 1024 * 1024) as usize);
            }
        }

        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            if stop_flag.load(Ordering::Relaxed) {
                break;
            }
            match chunk {
                Ok(bytes) => {
                    if let Ok(mut g) = shared.inner.lock() {
                        if g.aborted {
                            break;
                        }
                        g.data.extend_from_slice(&bytes);
                        shared.cvar.notify_all();
                    }
                }
                Err(e) => {
                    if let Ok(mut g) = shared.inner.lock() {
                        g.failed = Some(e.to_string());
                        shared.cvar.notify_all();
                    }
                    return;
                }
            }
        }
        if let Ok(mut g) = shared.inner.lock() {
            g.finished = true;
            shared.cvar.notify_all();
        }
    });
}

fn open_warm_output(
    volume_bits: Arc<AtomicU32>,
    paused: Arc<AtomicBool>,
    clear_ring: Arc<AtomicBool>,
    played_frames: Arc<AtomicU64>,
) -> Option<(cpal::Stream, Producer<f32>, u32, usize)> {
    let host = cpal::default_host();
    let device = host.default_output_device()?;
    let default_cfg = device.default_output_config().ok()?;
    let dst_rate = default_cfg.sample_rate().0;
    let dst_channels = default_cfg.channels() as usize;
    let sample_format = default_cfg.sample_format();
    let stream_cfg: cpal::StreamConfig = default_cfg.into();

    let ring_capacity = (dst_rate as usize) * 2 * 2;
    let (producer, mut consumer) = RingBuffer::<f32>::new(ring_capacity);

    let stream = match sample_format {
        cpal::SampleFormat::F32 => device.build_output_stream(
            &stream_cfg,
            move |data: &mut [f32], _| {
                if clear_ring.swap(false, Ordering::AcqRel) {
                    while consumer.pop().is_ok() {}
                }
                if paused.load(Ordering::Relaxed) {
                    data.fill(0.0);
                    return;
                }
                let vol = f32::from_bits(volume_bits.load(Ordering::Relaxed));
                let mut frames = 0u64;
                let mut had_audio = false;
                for frame in data.chunks_mut(dst_channels) {
                    if let Ok(l_raw) = consumer.pop() {
                        let r_raw = consumer.pop().unwrap_or(l_raw);
                        let l = l_raw * vol;
                        let r = r_raw * vol;
                        had_audio = true;
                        if dst_channels >= 2 {
                            frame[0] = l;
                            frame[1] = r;
                            for extra in &mut frame[2..] {
                                *extra = 0.0;
                            }
                        } else if dst_channels == 1 {
                            frame[0] = (l + r) * 0.5;
                        }
                    } else {
                        for s in frame.iter_mut() {
                            *s = 0.0;
                        }
                    }
                    frames += 1;
                }
                if had_audio {
                    played_frames.fetch_add(frames, Ordering::Relaxed);
                }
            },
            |err| eprintln!("[audio] cpal error: {err}"),
            None,
        ),
        cpal::SampleFormat::I16 => device.build_output_stream(
            &stream_cfg,
            move |data: &mut [i16], _| {
                if clear_ring.swap(false, Ordering::AcqRel) {
                    while consumer.pop().is_ok() {}
                }
                if paused.load(Ordering::Relaxed) {
                    data.fill(0);
                    return;
                }
                let vol = f32::from_bits(volume_bits.load(Ordering::Relaxed));
                let mut frames = 0u64;
                let mut had_audio = false;
                for frame in data.chunks_mut(dst_channels) {
                    if let Ok(l_raw) = consumer.pop() {
                        let r_raw = consumer.pop().unwrap_or(l_raw);
                        let l = (l_raw * vol).clamp(-1.0, 1.0);
                        let r = (r_raw * vol).clamp(-1.0, 1.0);
                        had_audio = true;
                        if dst_channels >= 2 {
                            frame[0] = (l * i16::MAX as f32) as i16;
                            frame[1] = (r * i16::MAX as f32) as i16;
                        } else if dst_channels == 1 {
                            frame[0] = ((l + r) * 0.5 * i16::MAX as f32) as i16;
                        }
                    } else {
                        for s in frame.iter_mut() {
                            *s = 0;
                        }
                    }
                    frames += 1;
                }
                if had_audio {
                    played_frames.fetch_add(frames, Ordering::Relaxed);
                }
            },
            |err| eprintln!("[audio] cpal error: {err}"),
            None,
        ),
        _ => return None,
    }
    .ok()?;

    stream.play().ok()?;
    Some((stream, producer, dst_rate, ring_capacity))
}

fn audio_supervisor(
    app: AppHandle,
    client: Client,
    rx: mpsc::Receiver<ControlMsg>,
    volume_bits: Arc<AtomicU32>,
    state: Arc<Mutex<PlaybackState>>,
) {
    // Open WASAPI output stream ONCE at startup and keep it warm forever!
    // Track switching becomes instant (sub-ms hardware handoff, zero reopen lag).
    let paused = Arc::new(AtomicBool::new(true));
    let clear_ring = Arc::new(AtomicBool::new(false));
    let played_frames = Arc::new(AtomicU64::new(0));

    let warm = open_warm_output(
        Arc::clone(&volume_bits),
        Arc::clone(&paused),
        Arc::clone(&clear_ring),
        Arc::clone(&played_frames),
    );

    let (_keep_stream_alive, job_tx) = match warm {
        Some((stream, producer, dst_rate, ring_capacity)) => {
            let (jtx, jrx) = mpsc::channel::<DecodeJob>();
            let dec_app = app.clone();
            let dec_state = Arc::clone(&state);
            let dec_paused = Arc::clone(&paused);
            let dec_clear = Arc::clone(&clear_ring);
            let dec_pf = Arc::clone(&played_frames);

            let _ = thread::Builder::new()
                .name("vyune-decoder".to_string())
                .spawn(move || {
                    decoder_worker(
                        dec_app,
                        dec_state,
                        jrx,
                        producer,
                        dst_rate,
                        ring_capacity,
                        dec_paused,
                        dec_clear,
                        dec_pf,
                    );
                });

            (Some(stream), Some(jtx))
        }
        None => (None, None),
    };

    let mut active: Option<ActiveHandle> = None;
    let mut last_emit = Instant::now();

    loop {
        match rx.recv_timeout(Duration::from_millis(80)) {
            Ok(ControlMsg::Load {
                track_id,
                url,
                user_agent,
                content_length,
                duration_hint,
            }) => {
                if let Some(prev) = active.take() {
                    prev.cancel();
                }

                // Clear old ring samples immediately and unpause hardware output
                clear_ring.store(true, Ordering::SeqCst);
                played_frames.store(0, Ordering::Relaxed);
                paused.store(false, Ordering::SeqCst);

                let Some(ref tx) = job_tx else {
                    if let Ok(mut s) = state.lock() {
                        s.track_id = Some(track_id);
                        s.status = "error".to_string();
                        s.error = Some("No audio output device available".to_string());
                    }
                    emit_state(&app, &state);
                    continue;
                };

                let shared = SharedStream::new(content_length);
                let stop_flag = Arc::new(AtomicBool::new(false));
                let seek_req_ms = Arc::new(AtomicU64::new(u64::MAX));
                let position_ms = Arc::new(AtomicU64::new(0));

                if let Ok(mut s) = state.lock() {
                    s.track_id = Some(track_id.clone());
                    s.status = "loading".to_string();
                    s.position_sec = 0.0;
                    s.duration_sec = duration_hint;
                    s.error = None;
                }
                emit_state(&app, &state);

                let ua = user_agent.unwrap_or_else(|| {
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36".to_string()
                });

                spawn_downloader(
                    client.clone(),
                    url.clone(),
                    ua,
                    content_length,
                    Arc::clone(&shared),
                    Arc::clone(&stop_flag),
                );

                let _ = tx.send(DecodeJob {
                    track_id: track_id.clone(),
                    url,
                    duration_hint,
                    shared: Arc::clone(&shared),
                    stop_flag: Arc::clone(&stop_flag),
                    seek_req_ms: Arc::clone(&seek_req_ms),
                    position_ms: Arc::clone(&position_ms),
                });

                active = Some(ActiveHandle {
                    track_id,
                    duration_sec: duration_hint,
                    shared,
                    stop_flag,
                    seek_req_ms,
                    position_ms,
                });
            }
            Ok(ControlMsg::Pause) => {
                paused.store(true, Ordering::SeqCst);
                if let Ok(mut s) = state.lock() {
                    if s.status == "playing" {
                        s.status = "paused".to_string();
                    }
                }
                emit_state(&app, &state);
            }
            Ok(ControlMsg::Resume) => {
                paused.store(false, Ordering::SeqCst);
                if let Ok(mut s) = state.lock() {
                    if s.status == "paused" {
                        s.status = "playing".to_string();
                    }
                }
                emit_state(&app, &state);
            }
            Ok(ControlMsg::Seek(sec)) => {
                if let Some(ref a) = active {
                    let ms = (sec * 1000.0) as u64;
                    a.seek_req_ms.store(ms, Ordering::SeqCst);
                    a.position_ms.store(ms, Ordering::SeqCst);
                    clear_ring.store(true, Ordering::SeqCst);
                    if let Ok(mut s) = state.lock() {
                        s.position_sec = sec;
                    }
                    emit_state(&app, &state);
                }
            }
            Ok(ControlMsg::Stop) => {
                if let Some(prev) = active.take() {
                    prev.cancel();
                }
                paused.store(true, Ordering::SeqCst);
                clear_ring.store(true, Ordering::SeqCst);
                if let Ok(mut s) = state.lock() {
                    s.track_id = None;
                    s.status = "idle".to_string();
                    s.position_sec = 0.0;
                    s.duration_sec = 0.0;
                    s.error = None;
                }
                emit_state(&app, &state);
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Some(ref a) = active {
                    if !paused.load(Ordering::Relaxed)
                        && last_emit.elapsed() >= Duration::from_millis(120)
                    {
                        let pos = a.position_ms.load(Ordering::Relaxed) as f64 / 1000.0;
                        let mut should_emit = false;
                        if let Ok(mut s) = state.lock() {
                            if s.status == "playing" && s.track_id.as_deref() == Some(&a.track_id) {
                                s.position_sec = pos;
                                if s.duration_sec <= 0.0 && a.duration_sec > 0.0 {
                                    s.duration_sec = a.duration_sec;
                                }
                                should_emit = true;
                            }
                        }
                        if should_emit {
                            emit_state(&app, &state);
                            last_emit = Instant::now();
                        }
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn decoder_worker(
    app: AppHandle,
    state: Arc<Mutex<PlaybackState>>,
    job_rx: mpsc::Receiver<DecodeJob>,
    mut producer: Producer<f32>,
    dst_rate: u32,
    ring_capacity: usize,
    paused: Arc<AtomicBool>,
    clear_ring: Arc<AtomicBool>,
    played_frames: Arc<AtomicU64>,
) {
    while let Ok(mut job) = job_rx.recv() {
        // Coalesce rapid clicks: always jump straight to the latest queued song!
        while let Ok(newer) = job_rx.try_recv() {
            job.stop_flag.store(true, Ordering::SeqCst);
            job.shared.abort();
            job = newer;
        }
        decode_single_job(
            &app,
            &state,
            &job,
            &mut producer,
            dst_rate,
            ring_capacity,
            &paused,
            &clear_ring,
            &played_frames,
        );
    }
}

#[allow(clippy::too_many_arguments)]
fn decode_single_job(
    app: &AppHandle,
    state: &Arc<Mutex<PlaybackState>>,
    job: &DecodeJob,
    producer: &mut Producer<f32>,
    dst_rate: u32,
    ring_capacity: usize,
    paused: &Arc<AtomicBool>,
    clear_ring: &Arc<AtomicBool>,
    played_frames: &Arc<AtomicU64>,
) {
    let fail = |msg: String| {
        if !job.stop_flag.load(Ordering::Relaxed) {
            if let Ok(mut s) = state.lock() {
                if s.track_id.as_deref() == Some(&job.track_id) {
                    s.status = "error".to_string();
                    s.error = Some(msg);
                }
            }
            emit_state(app, state);
        }
    };

    if let Err(e) = job.shared.wait_for_bytes(INITIAL_PREBUFFER_BYTES) {
        if e != "aborted" {
            fail(format!("Buffer failed: {e}"));
        }
        return;
    }

    let reader = StreamReader {
        shared: Arc::clone(&job.shared),
        pos: 0,
    };
    let mss = MediaSourceStream::new(Box::new(reader), Default::default());

    let mut hint = Hint::new();
    let lower_url = job.url.to_lowercase();
    if lower_url.contains(".mp4")
        || lower_url.contains(".m4a")
        || lower_url.contains(".aac")
        || lower_url.contains("mime=audio%2fmp4")
        || lower_url.contains("mime=audio/mp4")
        || lower_url.contains("itag=140")
        || lower_url.contains("itag=141")
        || lower_url.contains("googlevideo.com")
    {
        hint.with_extension("mp4");
    } else if lower_url.contains(".mp3") {
        hint.with_extension("mp3");
    } else if lower_url.contains(".flac") {
        hint.with_extension("flac");
    } else if lower_url.contains(".ogg") {
        hint.with_extension("ogg");
    }

    let probed = match symphonia::default::get_probe().format(
        &hint,
        mss,
        &FormatOptions::default(),
        &MetadataOptions::default(),
    ) {
        Ok(p) => p,
        Err(e) => {
            fail(format!("Probe error: {e}"));
            return;
        }
    };

    let mut format = probed.format;
    let Some(track) = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
    else {
        fail("No playable audio track found".to_string());
        return;
    };

    let audio_track_id = track.id;
    let codec_params = track.codec_params.clone();
    let src_rate = codec_params.sample_rate.unwrap_or(44_100);
    let src_channels = codec_params.channels.map(|c| c.count()).unwrap_or(2).max(1);
    let duration_sec = codec_params
        .n_frames
        .zip(codec_params.sample_rate)
        .map(|(frames, sr)| frames as f64 / sr as f64)
        .filter(|&d| d > 0.0)
        .unwrap_or(job.duration_hint);

    let mut decoder =
        match symphonia::default::get_codecs().make(&codec_params, &DecoderOptions::default()) {
            Ok(d) => d,
            Err(e) => {
                fail(format!("Decoder init error: {e}"));
                return;
            }
        };

    // Signal playing immediately on warm hardware stream!
    played_frames.store(0, Ordering::Relaxed);
    clear_ring.store(true, Ordering::SeqCst);
    paused.store(false, Ordering::SeqCst);
    if !job.stop_flag.load(Ordering::Relaxed) {
        if let Ok(mut s) = state.lock() {
            if s.track_id.as_deref() == Some(&job.track_id) {
                s.status = "playing".to_string();
                s.duration_sec = duration_sec;
                s.position_sec = 0.0;
            }
        }
        emit_state(app, state);
    }

    let ratio = src_rate as f64 / dst_rate.max(1) as f64;
    let mut frac_pos: f64 = 0.0;
    let mut sample_buf: Option<SampleBuffer<f32>> = None;
    let mut seek_base_ms: u64 = 0;

    while !job.stop_flag.load(Ordering::Relaxed) {
        let req = job.seek_req_ms.swap(u64::MAX, Ordering::AcqRel);
        if req != u64::MAX {
            let secs = (req as f64 / 1000.0).max(0.0);
            let time = Time {
                seconds: secs.floor() as u64,
                frac: secs.fract(),
            };
            if format
                .seek(
                    SeekMode::Coarse,
                    SeekTo::Time {
                        time,
                        track_id: Some(audio_track_id),
                    },
                )
                .is_ok()
            {
                decoder.reset();
                seek_base_ms = req;
                frac_pos = 0.0;
                played_frames.store(0, Ordering::Relaxed);
                clear_ring.store(true, Ordering::SeqCst);
            }
        }

        let played_ms = played_frames.load(Ordering::Relaxed) * 1000 / dst_rate.max(1) as u64;
        job.position_ms.store(
            (seek_base_ms + played_ms).min((duration_sec * 1000.0) as u64),
            Ordering::Relaxed,
        );

        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(e)) if e.kind() == io::ErrorKind::UnexpectedEof => break,
            Err(SymphoniaError::IoError(e)) if e.kind() == io::ErrorKind::Interrupted => return,
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(_) => break,
        };

        if packet.track_id() != audio_track_id {
            continue;
        }

        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        };

        let spec = *decoded.spec();
        let frames = decoded.frames();
        if frames == 0 {
            continue;
        }

        let buf = sample_buf.get_or_insert_with(|| SampleBuffer::<f32>::new(frames as u64, spec));
        if buf.capacity() < frames * src_channels {
            *buf = SampleBuffer::<f32>::new(frames as u64, spec);
        }
        buf.copy_interleaved_ref(decoded);
        let samples = buf.samples();

        while (frac_pos as usize) < frames {
            if job.stop_flag.load(Ordering::Relaxed)
                || job.seek_req_ms.load(Ordering::Relaxed) != u64::MAX
            {
                break;
            }
            let idx = frac_pos as usize;
            let next_idx = (idx + 1).min(frames - 1);
            let t = (frac_pos - idx as f64) as f32;

            let l0 = samples[idx * src_channels];
            let r0 = if src_channels >= 2 {
                samples[idx * src_channels + 1]
            } else {
                l0
            };
            let l1 = samples[next_idx * src_channels];
            let r1 = if src_channels >= 2 {
                samples[next_idx * src_channels + 1]
            } else {
                l1
            };

            let l = l0 + (l1 - l0) * t;
            let r = r0 + (r1 - r0) * t;

            while producer.slots() < 2 {
                if job.stop_flag.load(Ordering::Relaxed)
                    || job.seek_req_ms.load(Ordering::Relaxed) != u64::MAX
                {
                    break;
                }
                thread::sleep(Duration::from_millis(6));
            }
            let _ = producer.push(l);
            let _ = producer.push(r);

            frac_pos += ratio;
        }
        frac_pos -= frames as f64;
        if frac_pos < 0.0 {
            frac_pos = 0.0;
        }
    }

    if !job.stop_flag.load(Ordering::Relaxed) {
        let wait_start = Instant::now();
        while !job.stop_flag.load(Ordering::Relaxed)
            && producer.slots() < ring_capacity.saturating_sub(256)
            && wait_start.elapsed() < Duration::from_secs(3)
        {
            thread::sleep(Duration::from_millis(25));
        }
        if !job.stop_flag.load(Ordering::Relaxed) {
            if let Ok(mut s) = state.lock() {
                if s.track_id.as_deref() == Some(&job.track_id) {
                    s.status = "ended".to_string();
                    s.position_sec = duration_sec;
                }
            }
            emit_state(app, state);
        }
    }
}
