// Only links actually present in the provider biography; never guess handles.
export function artistSocials(bio: string) {
  const hosts: Record<string, string> = {
    'instagram.com': 'Instagram',
    'facebook.com': 'Facebook',
    'x.com': 'X',
    'twitter.com': 'X',
    'tiktok.com': 'TikTok',
    'youtube.com': 'YouTube',
  };
  const found = new Map<string, { label: string; url: string }>();
  for (const text of bio.match(/https?:\/\/[^\s<>]+/g) || []) {
    try {
      const u = new URL(text.replace(/[.,;)]+$/, ''));
      const h = u.hostname.replace(/^www\./, '');
      if (!hosts[h] || u.username || u.password || u.pathname === '/' || u.protocol !== 'https:')
        continue;
      found.set(hosts[h], { label: hosts[h], url: u.href });
    } catch {}
  }
  return [...found.values()];
}
