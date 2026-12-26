import { build } from 'bun';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

// Build the user's existing provider engine locally. No HTTP listener or persistent daemon.
const root = resolve(process.argv[2] || '.');
const engine = join(root, 'server/lyrics/index.ts');
if (!existsSync(engine)) throw Error('Pass the path to a VyuneHD checkout with dependencies installed.');
const work = mkdtempSync(join(tmpdir(), 'vyune-lyrics-'));
try {
  const entry = join(work, 'lookup.ts');
  await Bun.write(
    entry,
    `
    import { registerLyricsRoutes } from ${JSON.stringify(engine)};
    import { Hono } from ${JSON.stringify(Bun.resolveSync('hono', root))};
    const app = new Hono();
    registerLyricsRoutes(app);
    const query = new URLSearchParams(await Bun.stdin.json());
    const result = await app.request('/api/lyrics?' + query);
    if (!result.ok) process.exit(1);
    await Bun.write(Bun.stdout, '\\nVYUNE_RESULT=' + await result.text());
    process.exit(0);
  `,
  );
  const outfile = join(process.env.LOCALAPPDATA, 'app.vyune.desktop', 'lyrics-engine.exe');
  const result = await build({ entrypoints: [entry], compile: { outfile }, target: 'bun' });
  if (!result.success) throw new AggregateError(result.logs);
  console.log(outfile);
} finally {
  rmSync(work, { recursive: true, force: true });
}
