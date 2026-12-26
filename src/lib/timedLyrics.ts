import type { LyricsPayload, LyricLine } from './types';

// Only use authored timing. No manufactured syllable or word timestamps.
export function activeLine(lines: readonly LyricLine[], ms: number): number {
  let lo = 0,
    hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].timeMs <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
export function parseTime(raw: string | null): number {
  if (!raw) return NaN;
  if (/^\d+(\.\d+)?ms$/.test(raw)) return Number(raw.slice(0, -2));
  if (/^\d+(\.\d+)?s$/.test(raw)) return Number(raw.slice(0, -1)) * 1000;
  const match = /^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(raw);
  if (!match) return NaN;
  return ((Number(match[1] || 0) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000;
}
export function readTtml(ttml: string): LyricsPayload | null {
  if (!ttml || ttml.length > 2_000_000 || /<!DOCTYPE|<!ENTITY/i.test(ttml)) return null;
  const doc = new DOMParser().parseFromString(ttml, 'application/xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'tt') return null;
  const lines: LyricLine[] = [];
  for (const p of Array.from(doc.getElementsByTagNameNS('*', 'p'))) {
    const timeMs = parseTime(p.getAttribute('begin')),
      endMs = parseTime(p.getAttribute('end'));
    if (!Number.isFinite(timeMs) || !Number.isFinite(endMs) || endMs <= timeMs || !p.textContent?.trim())
      continue;
    const words: NonNullable<LyricLine['words']> = [];
    let simple = true;
    for (const child of Array.from(p.childNodes)) {
      if (child.nodeType === 3 && !child.textContent?.trim()) {
        if (words.length) words[words.length - 1].text += child.textContent;
        continue;
      }
      if (
        !(child instanceof Element) ||
        child.localName !== 'span' ||
        child.children.length ||
        child.hasAttribute('ttm:role')
      ) {
        simple = false;
        break;
      }
      const start = parseTime(child.getAttribute('begin')),
        end = parseTime(child.getAttribute('end'));
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        end <= start ||
        start < (words.at(-1)?.endMs ?? timeMs) ||
        end > endMs ||
        !child.textContent
      ) {
        simple = false;
        break;
      }
      words.push({ text: child.textContent, timeMs: start, endMs: end });
    }
    // Complex TTML remains intact for Binimum; the strip falls back to the original line.
    lines.push({
      timeMs,
      endMs,
      text: p.textContent.trim(),
      words: simple && words.length ? words : undefined,
    });
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.timeMs - b.timeMs);
  return { source: 'Local TTML', synced: true, lines, ttml };
}

// Convert supplied line timing to TTML for Binimum's line-scroll renderer.
// The next real boundary ends the display interval; no word timings are invented.
export function lineTtml(lines: readonly LyricLine[], durationSec: number): string | null {
  if (!lines.length) return null;
  const esc = (text: string) =>
    text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const sorted = lines
    .filter((l) => Number.isFinite(l.timeMs) && l.timeMs >= 0 && l.text.trim())
    .slice()
    .sort((a, b) => a.timeMs - b.timeMs);
  const body = sorted
    .map((l, i) => {
      const end = l.endMs && l.endMs > l.timeMs ? l.endMs : sorted[i + 1]?.timeMs || durationSec * 1000;
      if (!Number.isFinite(end) || end <= l.timeMs) return '';
      const words = l.words;
      const explicit =
        words &&
        words.length > 1 &&
        words.map((w) => w.text).join('') === l.text &&
        words.every(
          (w, index) =>
            Number.isFinite(w.timeMs) &&
            Number.isFinite(w.endMs) &&
            w.timeMs >= (words[index - 1]?.endMs ?? l.timeMs) &&
            w.endMs > w.timeMs &&
            w.endMs <= end,
        );
      const text = explicit
        ? words!
            .map(
              (w) =>
                '<span begin="' +
                w.timeMs / 1000 +
                's" end="' +
                w.endMs / 1000 +
                's">' +
                esc(w.text) +
                '</span>',
            )
            .join('')
        : esc(l.text);
      return '<p begin="' + l.timeMs / 1000 + 's" end="' + end / 1000 + 's">' + text + '</p>';
    })
    .join('');
  return body ? '<tt xmlns="http://www.w3.org/ns/ttml"><body><div>' + body + '</div></body></tt>' : null;
}
