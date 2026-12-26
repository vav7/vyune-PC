use crate::models::Track;

/// Normalize text for fuzzy track identity comparison.
pub fn normalize_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut last_space = true;
    for ch in input.chars() {
        if ch.is_alphanumeric() {
            for lc in ch.to_lowercase() {
                out.push(lc);
            }
            last_space = false;
        } else if !last_space {
            out.push(' ');
            last_space = true;
        }
    }
    out.trim().to_string()
}

/// Remove "(feat. ...)", "[Official Video]", etc. for clean title matching.
pub fn clean_title(title: &str) -> String {
    let mut s = title.to_string();
    for (open, close) in [('(', ')'), ('[', ']')] {
        while let Some(start) = s.find(open) {
            if let Some(end_rel) = s[start..].find(close) {
                let inner = s[start + 1..start + end_rel].to_lowercase();
                let noisy = inner.contains("feat")
                    || inner.contains("ft.")
                    || inner.contains("official")
                    || inner.contains("video")
                    || inner.contains("audio")
                    || inner.contains("lyric")
                    || inner.contains("from ")
                    || inner.contains("remaster");
                if noisy {
                    s.replace_range(start..=start + end_rel, " ");
                } else {
                    break;
                }
            } else {
                break;
            }
        }
    }
    normalize_text(&s)
}

fn token_overlap(a: &str, b: &str) -> f64 {
    let ta: Vec<&str> = a.split_whitespace().collect();
    let tb: Vec<&str> = b.split_whitespace().collect();
    if ta.is_empty() || tb.is_empty() {
        return 0.0;
    }
    let matches = ta.iter().filter(|t| tb.contains(t)).count();
    (2.0 * matches as f64) / (ta.len() + tb.len()) as f64
}

/// Strict candidate verification so JioSaavn NEVER substitutes a wrong song.
/// Returns a positive score (>= 90) ONLY when title, artist, and duration all genuinely match.
pub fn score_candidate(
    candidate: &Track,
    target_title: &str,
    target_artist: &str,
    target_duration: u64,
) -> i32 {
    let ct = clean_title(&candidate.title);
    let tt = clean_title(target_title);
    if ct.is_empty() || tt.is_empty() {
        return -100;
    }

    // 1. Title must closely match
    let title_sim = if ct == tt {
        1.0
    } else {
        token_overlap(&ct, &tt)
    };
    if title_sim < 0.80 {
        return -100;
    }

    // 2. Artist must genuinely overlap (when target artist is known)
    let ca = normalize_text(&candidate.artists.join(" "));
    let ta = normalize_text(target_artist);
    let mut artist_score = 0;
    if !ta.is_empty() {
        if ca.is_empty() {
            return -100;
        }
        let artist_sim = if ca.contains(&ta) || ta.contains(&ca) {
            1.0
        } else {
            token_overlap(&ca, &ta)
        };
        if artist_sim < 0.50 {
            return -100;
        }
        artist_score = (artist_sim * 40.0) as i32;
    }

    // 3. Duration must agree closely (reject wrong versions / remixes / radio edits)
    let mut dur_score = 0;
    if target_duration > 0 && candidate.duration > 0 {
        let diff = candidate.duration.abs_diff(target_duration);
        if diff > 10 {
            return -100;
        }
        dur_score = if diff <= 3 { 25 } else { 15 };
    }

    let mut score = (title_sim * 60.0) as i32 + artist_score + dur_score;

    if candidate.explicit {
        score += 3;
    }
    if candidate.bitrate_kbps.unwrap_or(0) >= 320 {
        score += 4;
    }

    // Reject unwanted covers/slowed/karaoke unless explicitly asked for
    let lower_c = candidate.title.to_lowercase();
    let lower_t = target_title.to_lowercase();
    for bad in [
        "slowed",
        "reverb",
        "karaoke",
        "8d",
        "nightcore",
        "cover",
        "instrumental",
        "remix",
        "live",
    ] {
        if lower_c.contains(bad) && !lower_t.contains(bad) {
            return -100;
        }
    }

    score
}
