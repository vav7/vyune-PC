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

/// Score a candidate track against a target title / artist / duration.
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

    let mut score: i32 = 0;

    if ct == tt {
        score += 60;
    } else {
        score += (token_overlap(&ct, &tt) * 50.0) as i32;
    }

    let ca = normalize_text(&candidate.artists.join(" "));
    let ta = normalize_text(target_artist);
    if !ta.is_empty() && !ca.is_empty() {
        if ca.contains(&ta) || ta.contains(&ca) {
            score += 35;
        } else {
            score += (token_overlap(&ca, &ta) * 30.0) as i32;
        }
    }

    if target_duration > 0 && candidate.duration > 0 {
        let diff = candidate.duration.abs_diff(target_duration);
        if diff <= 3 {
            score += 20;
        } else if diff <= 8 {
            score += 10;
        } else if diff > 25 {
            score -= 30;
        }
    }

    if candidate.explicit {
        score += 4;
    }
    if candidate.bitrate_kbps.unwrap_or(0) >= 320 {
        score += 5;
    }

    // Penalize unwanted covers/slowed/karaoke unless explicitly requested
    let lower_c = candidate.title.to_lowercase();
    let lower_t = target_title.to_lowercase();
    for bad in ["slowed", "reverb", "karaoke", "8d", "nightcore", "cover", "instrumental", "live"] {
        if lower_c.contains(bad) && !lower_t.contains(bad) {
            score -= 40;
        }
    }

    score
}
