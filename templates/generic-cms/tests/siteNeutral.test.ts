import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SITE_IDENTITY_MARKERS, validateBundle } from '../scripts/validate-bundle.mjs';

const root = path.resolve(__dirname, '..');

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

function fakeBundle(script: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'qms-site-neutral-'));
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><div id="root"></div><script type="module" src="./assets/app.js"></script>');
  writeFileSync(path.join(dir, 'assets', 'app.js'), script);
  return dir;
}

describe('default build carries no site identity', () => {
  it('build inputs (source, entry HTML and default config) name no specific site', () => {
    const inputs = [
      ...filesUnder(path.join(root, 'src')),
      path.join(root, 'index.html'),
      path.join(root, 'cms.config.json')
    ];
    const hits = inputs.flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return (SITE_IDENTITY_MARKERS as RegExp[]).filter((marker) => marker.test(text)).map((marker) => `${path.relative(root, file)}: ${marker.source}`);
    });
    expect(hits).toEqual([]);
  });

  it('the default config uses neutral placeholders', () => {
    const config = JSON.parse(readFileSync(path.join(root, 'cms.config.json'), 'utf8'));
    expect(config.site.title).toBe('Qortal Site');
    expect(config.admin.qdnName).toBe('');
    expect(config.appearance.template).toBe('default');
  });

  it('the bundle validator rejects a build that contains a site name', () => {
    const result = validateBundle(fakeBundle('console.log("The Corbett Report");'));
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('site-specific text');
  });

  it('the bundle validator accepts a neutral build', () => {
    const result = validateBundle(fakeBundle('console.log("Qortal Site");'));
    expect(result.errors).toEqual([]);
    expect(result.checks).toContain('no site-specific names are bundled');
  });
});

describe('site builds with their own config', () => {
  it('skip the neutrality check only when asked, so a site may carry its own title', () => {
    const result = validateBundle(fakeBundle('console.log("The Corbett Report");'), { siteNeutral: false });
    expect(result.errors).toEqual([]);
  });
});
