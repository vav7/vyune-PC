const memory = new Map<string, { data: unknown; ts: number }>();

export function readSwr<T>(key: string, maxAgeMs: number, persist = false): T | null {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.ts < maxAgeMs) return hit.data as T;
  if (persist) {
    try {
      const raw = localStorage.getItem(`vyune:swr:${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { data: T; ts: number };
        if (Date.now() - parsed.ts < maxAgeMs * 6) {
          memory.set(key, parsed);
          while (memory.size > 80) memory.delete(memory.keys().next().value!);
          return parsed.data;
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export function writeSwr<T>(key: string, data: T, persist = false): void {
  const entry = { data, ts: Date.now() };
  memory.set(key, entry);
  while (memory.size > 80) memory.delete(memory.keys().next().value!);
  if (persist) {
    try {
      localStorage.setItem(`vyune:swr:${key}`, JSON.stringify(entry));
    } catch {
      // ignore quota errors
    }
  }
}

export function clearSwr(): void {
  memory.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('vyune:swr:')) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent('vyune:cache-cleared'));
}
