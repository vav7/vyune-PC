use super::*;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;

#[test]
fn cancelled_read_does_not_retry_forever() {
    let buffer = BlockBuffer::new(16);
    let mut reader = BlockReader::new(buffer.clone());
    buffer.abort();
    assert_eq!(
        reader.read_exact(&mut [0; 8]).unwrap_err().kind(),
        io::ErrorKind::ConnectionAborted
    );
}

// Exercise the real output callback with silent mono PCM, including an
// interrupted request before the first response headers arrive.
#[test]
#[ignore = "requires an audio output device"]
fn switch_while_probing_then_pause_and_resume() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let (arrived, probe) = mpsc::channel();
    thread::spawn(move || {
        let (mut slow, _) = listener.accept().unwrap();
        let mut first = String::new();
        BufReader::new(&mut slow).read_line(&mut first).unwrap();
        arrived.send(()).unwrap();
        // Five seconds of 8 kHz signed 16-bit silence.
        let mut wav = b"RIFF".to_vec();
        wav.extend(80036_u32.to_le_bytes());
        wav.extend(b"WAVEfmt ");
        wav.extend(16_u32.to_le_bytes());
        wav.extend([1, 0, 1, 0]);
        wav.extend(8000_u32.to_le_bytes());
        wav.extend(16000_u32.to_le_bytes());
        wav.extend([2, 0, 16, 0]);
        wav.extend(b"data");
        wav.extend(80000_u32.to_le_bytes());
        wav.resize(80044, 0);
        for _ in 0..=block_count(wav.len() as u64) {
            let (mut stream, _) = listener.accept().unwrap();
            let mut range = String::new();
            for line in BufReader::new(&stream).lines() {
                let line = line.unwrap().to_lowercase();
                if line.is_empty() {
                    break;
                }
                if let Some(value) = line.strip_prefix("range: bytes=") {
                    range = value.to_owned();
                }
            }
            let (a, b) = range.split_once('-').unwrap();
            let body = &wav[a.parse::<usize>().unwrap()..=b.parse::<usize>().unwrap()];
            write!(stream,"HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {a}-{b}/80044\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",body.len()).unwrap();
            stream.write_all(body).unwrap();
        }
    });
    let engine = AudioEngine::start(Arc::new(|_| {}), Client::new());
    let wait = |status: &str, pos: f64| {
        let now = Instant::now();
        loop {
            let state = engine.get_state();
            if state.status == status && state.position_sec >= pos {
                break;
            }
            assert!(
                state.error.is_none() && now.elapsed() < Duration::from_secs(4),
                "{state:?}"
            );
            thread::sleep(Duration::from_millis(20));
        }
    };
    engine.load_and_play("slow".into(), format!("{base}/slow"), None, None, 5.);
    probe
        .recv_timeout(Duration::from_secs(3))
        .expect("probe did not start");
    engine.load_and_play(
        "silent".into(),
        format!("{base}/silent.wav"),
        None,
        None,
        5.,
    );
    wait("playing", 0.15);
    engine.pause();
    wait("paused", 0.);
    engine.resume();
    wait("playing", 0.45);
    engine.stop();
    wait("idle", 0.);
}
