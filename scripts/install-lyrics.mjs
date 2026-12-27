import { build } from 'bun';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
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
    const lookup = async () => {
      const result = await app.request('/api/lyrics?' + query);
      if (!result.ok) throw new Error('Lookup failed');
      return result.json();
    };
    let answer = await lookup();
    // The engine returns a provisional sheet while slower providers are still running.
    // Allow one bounded read of its in-process cache before the helper exits.
    if (answer.upgrading && !answer.primary?.isWordSynced && !query.get('source')) {
      if (answer.isrc) query.set('isrc', answer.isrc);
      await Bun.sleep(1800);
      const upgrade = await Promise.race([lookup().catch(() => null), Bun.sleep(1100)]);
      if (upgrade?.primary && (upgrade.primary.isWordSynced || !answer.primary?.isSynced ||
          upgrade.primary.isSynced)) answer = upgrade;
    }
    await Bun.write(Bun.stdout, '\\nVYUNE_RESULT=' + JSON.stringify(answer));
    process.exit(0);
  `,
  );
  const destination = join(process.env.LOCALAPPDATA, 'app.vyune.desktop');
  mkdirSync(destination, { recursive: true });
  const outfile = join(destination, 'lyrics-engine.exe');
  const result = await build({ entrypoints: [entry], compile: { outfile }, target: 'bun' });
  if (!result.success) throw new AggregateError(result.logs);
  console.log(outfile);
  if (process.argv.includes('--personal-installer')) {
    // Keep the machine-specific path and compiled helper outside source control.
    const config = join(tmpdir(), 'vyune-lyrics.conf.json');
    await Bun.write(
      config,
      JSON.stringify({ bundle: { resources: { [outfile]: 'lyrics-engine.exe' } } }),
    );
    console.log(config);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
