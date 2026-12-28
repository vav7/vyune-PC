use std::io::{self, Read, Seek, SeekFrom};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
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

type StateSink = Arc<dyn Fn(PlaybackState) + Send + Sync>;

// Parallel block-based seek-aware downloader:
// Block 0 is small (32 KB) so decoding starts almost instantly while 4 workers pull ahead.
const FIRST_BLOCK: u64 = 32 * 1024;
const BLOCK_SIZE: u64 = 256 * 1024;
const WORKERS: usize = 4;
const MAX_RETRIES: u32 = 4;
const STALL_TIMEOUT: Duration = Duration::from_secs(15);

fn block_start(idx: usize) -> u64 {
    if idx == 0 {
        0
    } else {
        FIRST_BLOCK + (idx as u64 - 1) * BLOCK_SIZE
    }
}

fn block_of(pos: u64) -> usize {
    if pos < FIRST_BLOCK {
        0
    } else {
        1 + ((pos - FIRST_BLOCK) / BLOCK_SIZE) as usize
    }
}

fn block_count(total: u64) -> usize {
    if total == 0 {
        0
    } else {
        block_of(total - 1) + 1
    }
}

fn host_of(url: &str) -> Option<&str> {
    url.split_once("://")?.1.split(['/', ':', '?']).next()
}

/// Switch a stalled/unreachable googlevideo URL to its backup cluster (`mn` + `fvip`).
fn second_host(url: &str) -> Option<String> {
    let host = host_of(url)?;
    if !host.ends_with(".googlevideo.com") {
        return None;
    }
    let query = url.split_once('?')?.1;
    let param = |name: &str| {
        query
            .split('&')
            .find_map(|p| p.strip_prefix(name)?.strip_prefix('='))
    };
    let mn = param("mn")?.replace("%2C", ",").replace("%2c", ",");
    let cluster = mn.split(',').nth(1)?;
    let server = param("fvip")?;
    if !cluster.starts_with("sn-")
        || server.is_empty()
        || !server.chars().all(|c| c.is_ascii_digit())
    {
        return None;
    }
    let next = format!("rr{server}---{cluster}.googlevideo.com");
    (next != host).then(|| url.replacen(&format!("//{host}"), &format!("//{next}"), 1))
}

struct BlockInner {
    blocks: Vec<Option<Vec<u8>>>,
    in_flight: Vec<bool>,
    want: usize,
    error: Option<String>,
    aborted: bool,
}

pub(crate) struct BlockBuffer {
    inner: Mutex<BlockInner>,
    ready: Condvar,
    pub total: u64,
}

impl BlockBuffer {
    pub fn new(total: u64) -> Arc<Self> {
        let n = block_count(total);
        Arc::new(Self {
            inner: Mutex::new(BlockInner {
                blocks: vec![None; n],
                in_flight: vec![false; n],
                want: 0,
                error: None,
                aborted: false,
            }),
            ready: Condvar::new(),
            total,
        })
    }

    pub fn abort(&self) {
        if let Ok(mut g) = self.inner.lock() {
            g.aborted = true;
            self.ready.notify_all();
        }
    }

    fn claim(&self) -> Option<usize> {
        let mut g = self.inner.lock().ok()?;
        if g.aborted || g.error.is_some() {
            return None;
        }
        let n = g.blocks.len();
        if n == 0 {
            return None;
        }
        let start = g.want.min(n - 1);
        for i in (start..n).chain(0..start) {
            if g.blocks[i].is_none() && !g.in_flight[i] {
                g.in_flight[i] = true;
                return Some(i);
            }
        }
        None
    }

    fn put(&self, idx: usize, data: Vec<u8>) {
        if let Ok(mut g) = self.inner.lock() {
            if idx < g.blocks.len() {
                g.blocks[idx] = Some(data);
                g.in_flight[idx] = false;
                self.ready.notify_all();
            }
        }
    }

    fn release(&self, idx: usize) {
        if let Ok(mut g) = self.inner.lock() {
            if idx < g.in_flight.len() {
                g.in_flight[idx] = false;
            }
        }
    }

    fn fail(&self, msg: String) {
        if let Ok(mut g) = self.inner.lock() {
            if g.error.is_none() {
                g.error = Some(msg);
            }
            self.ready.notify_all();
        }
    }

    fn range(&self, idx: usize) -> (u64, u64) {
        let start = block_start(idx);
        let end = block_start(idx + 1).min(self.total).saturating_sub(1);
        (start, end)
    }

    fn wait_for_block(&self, idx: usize) -> Result<(), String> {
        let mut g = self.inner.lock().map_err(|_| "lock poisoned".to_string())?;
        if idx >= g.blocks.len() {
            return Ok(());
        }
        g.want = idx;
        while g.blocks[idx].is_none() && !g.aborted && g.error.is_none() {
            let (ng, _) = self
                .ready
                .wait_timeout(g, Duration::from_millis(120))
                .map_err(|_| "wait error".to_string())?;
            g = ng;
        }
        if g.aborted {
            return Err("aborted".to_string());
        }
        if let Some(ref e) = g.error {
            return Err(e.clone());
        }
        Ok(())
    }
}

pub(crate) struct BlockReader {
    buf: Arc<BlockBuffer>,
    pos: u64,
}

impl BlockReader {
    pub fn new(buf: Arc<BlockBuffer>) -> Self {
        Self { buf, pos: 0 }
    }
}

impl Read for BlockReader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if self.pos >= self.buf.total {
            return Ok(0);
        }
        let idx = block_of(self.pos);
        let b_start = block_start(idx);
        let offset = (self.pos - b_start) as usize;

        let mut g = self
            .buf
            .inner
            .lock()
            .map_err(|_| io::Error::new(io::ErrorKind::Other, "lock poisoned"))?;
        g.want = idx;
        while g.blocks.get(idx).and_then(|b| b.as_ref()).is_none()
            && !g.aborted
            && g.error.is_none()
        {
            let (ng, _) = self
                .buf
                .ready
                .wait_timeout(g, Duration::from_millis(120))
                .map_err(|_| io::Error::new(io::ErrorKind::Other, "wait error"))?;
            g = ng;
        }
        if g.aborted {
            return Err(io::Error::new(io::ErrorKind::ConnectionAborted, "aborted"));
        }
        if let Some(ref err) = g.error {
            return Err(io::Error::new(io::ErrorKind::Other, err.clone()));
        }
        let Some(ref data) = g.blocks[idx] else {
            return Ok(0);
        };
        if offset >= data.len() {
            return Ok(0);
        }
        let avail = &data[offset..];
        let n = avail.len().min(out.len());
        out[..n].copy_from_slice(&avail[..n]);
        self.pos += n as u64;
        Ok(n)
    }
}

impl Seek for BlockReader {
    fn seek(&mut self, style: SeekFrom) -> io::Result<u64> {
        let next = match style {
            SeekFrom::Start(n) => n as i64,
            SeekFrom::Current(d) => self.pos as i64 + d,
            SeekFrom::End(d) => self.buf.total as i64 + d,
        };
        if next < 0 {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "negative seek"));
        }
        self.pos = (next as u64).min(self.buf.total);
        Ok(self.pos)
    }
}

impl MediaSource for BlockReader {
    fn is_seekable(&self) -> bool {
        true
    }

    fn byte_len(&self) -> Option<u64> {
        Some(self.buf.total)
    }
}

/// Probe total content length when a non-googlevideo server didn't provide it upfront.
async fn probe_content_length(client: &Client, url: &str, ua: &str) -> Option<u64> {
    let res = client
        .get(url)
        .header("User-Agent", ua)
        .header("Range", "bytes=0-0")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    if let Some(cr) = res
        .headers()
        .get("content-range")
        .and_then(|v| v.to_str().ok())
    {
        if let Some(tot) = cr
            .rsplit('/')
            .next()
            .and_then(|s| s.trim().parse::<u64>().ok())
        {
            return Some(tot);
        }
    }
    (res.status() == reqwest::StatusCode::OK)
        .then(|| res.content_length())
        .flatten()
}

/// Spawn 4 concurrent range workers filling `buf`.
/// Uses `&range=a-b` query param for googlevideo.com and standard `Range:` header otherwise.
pub(crate) fn spawn_parallel_download(
    client: Client,
    url: String,
    user_agent: String,
    buf: Arc<BlockBuffer>,
    stop_flag: Arc<AtomicBool>,
) {
    let current_url = Arc::new(tokio::sync::Mutex::new(url));
    for _ in 0..WORKERS {
        let c = client.clone();
        let u = Arc::clone(&current_url);
        let ua = user_agent.clone();
        let b = Arc::clone(&buf);
        let stop = Arc::clone(&stop_flag);
        tauri::async_runtime::spawn(async move {
            loop {
                if stop.load(Ordering::Relaxed) {
                    return;
                }
                let Some(idx) = b.claim() else {
                    return;
                };
                let (start, end) = b.range(idx);
                let mut attempt = 0u32;

                loop {
                    if stop.load(Ordering::Relaxed) {
                        b.release(idx);
                        return;
                    }
                    let base = u.lock().await.clone();
                    let is_gv = base.contains("googlevideo.com");
                    let req = if is_gv {
                        c.get(format!("{base}&range={start}-{end}"))
                            .header("User-Agent", &ua)
                            .timeout(STALL_TIMEOUT)
                    } else {
                        c.get(&base)
                            .header("User-Agent", &ua)
                            .header("Range", format!("bytes={start}-{end}"))
                            .timeout(STALL_TIMEOUT)
                    };

                    match req.send().await {
                        Ok(resp) if resp.status().is_success() => {
                            match resp.bytes().await {
                                Ok(bytes) if bytes.len() as u64 == end - start + 1 => {
                                    b.put(idx, bytes.to_vec());
                                    break;
                                }
                                Ok(bytes) if bytes.len() as u64 == b.total => {
                                    // A server may ignore Range and send the complete file.
                                    for i in 0..block_count(b.total) {
                                        if stop.load(Ordering::Acquire) {
                                            return;
                                        }
                                        let (first, last) = b.range(i);
                                        b.put(i, bytes[first as usize..=last as usize].to_vec());
                                    }
                                    return;
                                }
                                Ok(_) | Err(_) => {
                                    attempt += 1;
                                }
                            }
                        }
                        Ok(resp) => {
                            let code = resp.status().as_u16();
                            if code >= 500 && is_gv {
                                let mut slot = u.lock().await;
                                if let Some(backup) = second_host(&slot) {
                                    *slot = backup;
                                }
                            }
                            if attempt >= MAX_RETRIES
                                || matches!(code, 400 | 401 | 403 | 404 | 410 | 416)
                            {
                                b.fail(format!("HTTP {code} fetching audio block {idx}"));
                                return;
                            }
                            attempt += 1;
                        }
                        Err(e) => {
                            if is_gv {
                                let mut slot = u.lock().await;
                                if let Some(backup) = second_host(&slot) {
                                    *slot = backup;
                                }
                            }
                            if attempt >= MAX_RETRIES {
                                b.fail(format!("Network error: {}", e.without_url()));
                                return;
                            }
                            attempt += 1;
                        }
                    }

                    if attempt > MAX_RETRIES {
                        b.fail(format!("Block {idx} failed after {MAX_RETRIES} retries"));
                        return;
                    }
                    tokio::time::sleep(Duration::from_millis(250 * attempt as u64)).await;
                }
            }
        });
    }
}

struct DecodeJob {
    track_id: String,
    url: String,
    user_agent: String,
    content_length: Option<u64>,
    duration_hint: f64,
    stop_flag: Arc<AtomicBool>,
    seek_req_ms: Arc<AtomicU64>,
    position_ms: Arc<AtomicU64>,
    buf_slot: Arc<Mutex<Option<Arc<BlockBuffer>>>>,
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
    stop_flag: Arc<AtomicBool>,
    seek_req_ms: Arc<AtomicU64>,
    position_ms: Arc<AtomicU64>,
    buf_slot: Arc<Mutex<Option<Arc<BlockBuffer>>>>,
}

impl ActiveHandle {
    fn cancel(&self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        if let Ok(mut slot) = self.buf_slot.lock() {
            if let Some(b) = slot.take() {
                b.abort();
            }
        }
    }
}

pub struct AudioEngine {
    tx: mpsc::Sender<ControlMsg>,
    volume_bits: Arc<AtomicU32>,
    state: Arc<Mutex<PlaybackState>>,
}

impl AudioEngine {
    pub fn new(app: AppHandle, client: Client) -> Self {
        Self::start(
            Arc::new(move |state| {
                let _ = app.emit("playback:state", state);
            }),
            client,
        )
    }

    fn start(app: StateSink, client: Client) -> Self {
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

fn emit_state(app: &StateSink, state: &Arc<Mutex<PlaybackState>>) {
    if let Ok(s) = state.lock() {
        let snapshot = s.clone();
        drop(s);
        app(snapshot);
    }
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
                        frames += 1;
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
                        frames += 1;
                        if dst_channels >= 2 {
                            frame[0] = (l * i16::MAX as f32) as i16;
                            frame[1] = (r * i16::MAX as f32) as i16;
                            for extra in &mut frame[2..] {
                                *extra = 0;
                            }
                        } else if dst_channels == 1 {
                            frame[0] = ((l + r) * 0.5 * i16::MAX as f32) as i16;
                        }
                    } else {
                        for s in frame.iter_mut() {
                            *s = 0;
                        }
                    }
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
    app: StateSink,
    client: Client,
    rx: mpsc::Receiver<ControlMsg>,
    volume_bits: Arc<AtomicU32>,
    state: Arc<Mutex<PlaybackState>>,
) {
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
            let dec_client = client.clone();
            let dec_state = Arc::clone(&state);
            let dec_paused = Arc::clone(&paused);
            let dec_clear = Arc::clone(&clear_ring);
            let dec_pf = Arc::clone(&played_frames);

            let _ = thread::Builder::new()
                .name("vyune-decoder".to_string())
                .spawn(move || {
                    decoder_worker(
                        dec_app,
                        dec_client,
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

                // Pause FIRST, then flush the ring buffer before the new track pushes byte 0
                paused.store(true, Ordering::SeqCst);
                clear_ring.store(true, Ordering::SeqCst);
                played_frames.store(0, Ordering::Relaxed);

                let Some(ref tx) = job_tx else {
                    if let Ok(mut s) = state.lock() {
                        s.track_id = Some(track_id);
                        s.status = "error".to_string();
                        s.error = Some("No audio output device available".to_string());
                    }
                    emit_state(&app, &state);
                    continue;
                };

                let stop_flag = Arc::new(AtomicBool::new(false));
                let seek_req_ms = Arc::new(AtomicU64::new(u64::MAX));
                let position_ms = Arc::new(AtomicU64::new(0));
                let buf_slot = Arc::new(Mutex::new(None));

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

                let _ = tx.send(DecodeJob {
                    track_id: track_id.clone(),
                    url,
                    user_agent: ua,
                    content_length,
                    duration_hint,
                    stop_flag: Arc::clone(&stop_flag),
                    seek_req_ms: Arc::clone(&seek_req_ms),
                    position_ms: Arc::clone(&position_ms),
                    buf_slot: Arc::clone(&buf_slot),
                });

                active = Some(ActiveHandle {
                    track_id,
                    duration_sec: duration_hint,
                    stop_flag,
                    seek_req_ms,
                    position_ms,
                    buf_slot,
                });
            }
            Ok(ControlMsg::Pause) => {
                if let Ok(mut s) = state.lock() {
                    paused.store(true, Ordering::SeqCst);
                    if s.status == "playing" || s.status == "loading" {
                        s.status = "paused".to_string();
                    }
                }
                emit_state(&app, &state);
            }
            Ok(ControlMsg::Resume) => {
                paused.store(false, Ordering::SeqCst);
                if let Ok(mut s) = state.lock() {
                    if s.status == "paused" {
                        s.status = if played_frames.load(Ordering::Acquire) > 0 {
                            "playing".to_string()
                        } else {
                            "loading".to_string()
                        };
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
                            if s.track_id.as_deref() == Some(&a.track_id)
                                && s.status == "loading"
                                && played_frames.load(Ordering::Acquire) > 0
                            {
                                s.status = "playing".to_string();
                            }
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
    app: StateSink,
    client: Client,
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
        while let Ok(newer) = job_rx.try_recv() {
            job.stop_flag.store(true, Ordering::SeqCst);
            job = newer;
        }
        decode_single_job(
            &app,
            &client,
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
    app: &StateSink,
    client: &Client,
    state: &Arc<Mutex<PlaybackState>>,
    job: &DecodeJob,
    producer: &mut Producer<f32>,
    dst_rate: u32,
    ring_capacity: usize,
    paused: &Arc<AtomicBool>,
    clear_ring: &Arc<AtomicBool>,
    played_frames: &Arc<AtomicU64>,
) {
    if job.stop_flag.load(Ordering::Acquire) {
        return;
    }
    let fail = |msg: String| {
        if !job.stop_flag.load(Ordering::Relaxed) {
            eprintln!("[audio] fail ({}): {msg}", job.track_id);
            if let Ok(mut s) = state.lock() {
                if s.track_id.as_deref() == Some(&job.track_id) {
                    s.status = "error".to_string();
                    s.error = Some(msg);
                }
            }
            emit_state(app, state);
        }
    };

    // Determine exact total byte length so 4 parallel workers can fetch any block immediately
    let total = match job.content_length {
        Some(len) if len > 0 => len,
        _ => {
            let c = client.clone();
            let u = job.url.clone();
            let ua = job.user_agent.clone();
            match tauri::async_runtime::block_on(async {
                tokio::select! {
                    result = probe_content_length(&c, &u, &ua) => result,
                    _ = async {
                        while !job.stop_flag.load(Ordering::Acquire) {
                            tokio::time::sleep(Duration::from_millis(40)).await;
                        }
                    } => None,
                }
            }) {
                Some(len) if len > 0 => len,
                _ => {
                    fail("Could not determine audio stream length".to_string());
                    return;
                }
            }
        }
    };

    let buf = BlockBuffer::new(total);
    // Publish under the same lock used by cancel. A cancelled probe has no
    // workers left to wake a reader waiting for the first block.
    {
        let Ok(mut slot) = job.buf_slot.lock() else {
            return;
        };
        if job.stop_flag.load(Ordering::Acquire) {
            return;
        }
        *slot = Some(Arc::clone(&buf));
    }

    spawn_parallel_download(
        client.clone(),
        job.url.clone(),
        job.user_agent.clone(),
        Arc::clone(&buf),
        Arc::clone(&job.stop_flag),
    );

    if let Err(e) = buf.wait_for_block(0) {
        if e != "aborted" {
            fail(format!("Buffer failed: {e}"));
        }
        return;
    }

    let reader = BlockReader::new(Arc::clone(&buf));
    let mss = MediaSourceStream::new(Box::new(reader), Default::default());

    let mut hint = Hint::new();
    let lower_url = job.url.to_lowercase();
    if lower_url.contains(".mp4")
        || lower_url.contains(".m4a")
        || lower_url.contains(".aac")
        || lower_url.contains("mime=audio%2fmp4")
        || lower_url.contains("mime=audio/mp4")
        || lower_url.contains("itag=140")
        || lower_url.contains("itag=139")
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
    let Some(track) = format.tracks().iter().find(|t| {
        t.codec_params.codec != CODEC_TYPE_NULL
            && symphonia::default::get_codecs()
                .get_codec(t.codec_params.codec)
                .is_some()
    }) else {
        fail("No playable audio track found".to_string());
        return;
    };

    let audio_track_id = track.id;
    let codec_params = track.codec_params.clone();
    let src_rate = codec_params.sample_rate.unwrap_or(44_100);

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

    // Wait for audio callback to finish draining the ring buffer (already armed by ControlMsg::Load)
    // BEFORE pushing packet 0 of the new track — prevents the first ~1-2s from ever being wiped!
    let flush_wait = Instant::now();
    while clear_ring.load(Ordering::Acquire) && flush_wait.elapsed() < Duration::from_millis(80) {
        if job.stop_flag.load(Ordering::Relaxed) {
            return;
        }
        thread::sleep(Duration::from_millis(1));
    }
    if job.stop_flag.load(Ordering::Acquire) {
        return;
    }
    clear_ring.store(false, Ordering::SeqCst);
    played_frames.store(0, Ordering::Relaxed);
    job.position_ms.store(0, Ordering::Relaxed);

    if !job.stop_flag.load(Ordering::Relaxed) {
        if let Ok(mut s) = state.lock() {
            if s.track_id.as_deref() == Some(&job.track_id) {
                // Keep the user intent set by Load, Pause or Resume during startup.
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
    let mut started_output = false;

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
                // Drain old audio before pushing post-seek samples
                paused.store(true, Ordering::SeqCst);
                clear_ring.store(true, Ordering::SeqCst);
                let sw = Instant::now();
                while clear_ring.load(Ordering::Acquire) && sw.elapsed() < Duration::from_millis(60)
                {
                    thread::sleep(Duration::from_millis(2));
                }
                clear_ring.store(false, Ordering::SeqCst);
                played_frames.store(0, Ordering::Relaxed);
                started_output = false;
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
            Err(SymphoniaError::IoError(e)) if e.kind() == io::ErrorKind::ConnectionAborted => {
                return
            }
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(e) => {
                fail(format!("Media read failed: {e}"));
                return;
            }
        };

        if packet.track_id() != audio_track_id {
            continue;
        }

        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(e) => {
                fail(format!("Media decode failed: {e}"));
                return;
            }
        };

        let spec = *decoded.spec();
        let src_channels = spec.channels.count();
        let frames = decoded.frames();
        if frames == 0 || src_channels == 0 {
            continue;
        }

        let sbuf = sample_buf.get_or_insert_with(|| SampleBuffer::<f32>::new(frames as u64, spec));
        if sbuf.capacity() < frames * src_channels {
            *sbuf = SampleBuffer::<f32>::new(frames as u64, spec);
        }
        sbuf.copy_interleaved_ref(decoded);
        let samples = sbuf.samples();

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
        // Release the startup gate only after queuing PCM. The supervisor
        // reports playing once the device has consumed the first frames.
        if !started_output {
            started_output = true;
            if let Ok(s) = state.lock() {
                if !job.stop_flag.load(Ordering::Acquire)
                    && s.track_id.as_deref() == Some(&job.track_id)
                    && matches!(s.status.as_str(), "loading" | "playing")
                {
                    paused.store(false, Ordering::SeqCst);
                }
            }
        }
    }

    if !job.stop_flag.load(Ordering::Relaxed) {
        if !started_output {
            fail("No decodable audio frames".to_string());
            return;
        }
        let mut wait_start = Instant::now();
        while !job.stop_flag.load(Ordering::Relaxed)
            && producer.slots() < ring_capacity.saturating_sub(256)
            && wait_start.elapsed() < Duration::from_secs(3)
        {
            if paused.load(Ordering::Acquire) {
                wait_start = Instant::now();
            }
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

#[cfg(test)]
mod tests;
