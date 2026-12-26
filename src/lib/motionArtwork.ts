// Select only explicitly video-only artwork variants. This is not a music/video
// resolver. No audio rendition is fetched and ambiguous manifests fall back to stills.
export function appleArtworkUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      (u.hostname.endsWith('.mzstatic.com') ||
        (u.hostname === 'mvod.itunes.apple.com' && u.pathname.startsWith('/itunes-assets/HLSMusic')))
    );
  } catch {
    return false;
  }
}
export function appleManifestUrl(raw: string): boolean {
  return appleArtworkUrl(raw) && new URL(raw).pathname.toLowerCase().endsWith('.m3u8');
}
export function selectSilentVariant(master: string, base: string): string | null {
  if (!appleManifestUrl(base) || !master.startsWith('#EXTM3U')) return null;
  const rows = master.split(/\r?\n/).map((s) => s.trim());
  // HLS CODECS describes the whole presentation. An external audio group
  // has its own URI for every rendition. Load only the separate video playlist.
  const audio = rows.filter((row) => row.startsWith('#EXT-X-MEDIA:') && /\bTYPE=AUDIO\b/.test(row));
  const candidates: { url: string; pixels: number; bandwidth: number; avc: boolean }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const info = rows[i];
    if (!info.startsWith('#EXT-X-STREAM-INF:')) continue;
    const group = info.match(/\bAUDIO="([^"]+)"/)?.[1];
    const codecs =
      info
        .match(/\bCODECS="([^"]+)"/)?.[1]
        .split(',')
        .map((c) => c.trim()) ?? [];
    const video = codecs.filter((c) => /^(avc[13]|hvc1|hev1|av01|vp09)\./i.test(c));
    if (video.length !== 1) continue;
    const next = rows[i + 1];
    if (!next || next.startsWith('#')) continue;
    if (group) {
      const tracks = audio.filter((row) => row.match(/\bGROUP-ID="([^"]+)"/)?.[1] === group);
      if (!tracks.length || !tracks.every((row) => /\bURI="[^"]+"/.test(row))) continue;
      if (
        !/_video_[^/]+\.m3u8(?:\?|$)/i.test(next) ||
        codecs.some((c) => c !== video[0] && !/^mp4a\./.test(c))
      )
        continue;
    } else if (codecs.length !== 1 || /\bAUDIO\s*=/.test(info)) continue;
    try {
      const url = new URL(next, base).href;
      if (!appleManifestUrl(url)) continue;
      const res = info.match(/\bRESOLUTION=(\d+)x(\d+)/);
      const bandwidth = Number(info.match(/(?:^|[:,])BANDWIDTH=(\d+)/)?.[1] || 0);
      const pixels = res ? Number(res[1]) * Number(res[2]) : 0;
      candidates.push({ url, pixels, bandwidth, avc: video[0].startsWith('avc') });
    } catch {}
  }
  const suitable = candidates.filter((c) => c.pixels > 0 && c.pixels <= 1920 * 1080);
  return (
    (suitable.length ? suitable : candidates).sort(
      (a, b) =>
        Number(b.avc) - Number(a.avc) ||
        (suitable.length ? b.pixels - a.pixels : a.pixels - b.pixels) ||
        a.bandwidth - b.bandwidth,
    )[0]?.url ?? null
  );
}

export function validArtworkPlaylist(playlist: string, base: string): boolean {
  if (!appleManifestUrl(base) || playlist.length > 500_000 || !playlist.startsWith('#EXTM3U'))
    return false;
  if (
    !playlist.includes('#EXTINF:') ||
    /#EXT-X-(?:STREAM-INF|KEY|SESSION-KEY|MEDIA|I-FRAME-STREAM-INF|PART|PRELOAD-HINT|RENDITION-REPORT):/i.test(
      playlist,
    )
  )
    return false;
  const segments = playlist
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter((row) => row && !row.startsWith('#'));
  if (!segments.length) return false;
  for (const row of playlist.matchAll(/\bURI="([^"]+)"/g)) segments.push(row[1]);
  try {
    return segments.every((segment) => appleArtworkUrl(new URL(segment, base).href));
  } catch {
    return false;
  }
}
