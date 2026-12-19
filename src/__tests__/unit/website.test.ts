import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(`website/${path}`, 'utf8');

const LAUNCH = {
  'public/index.html': 'Coming to iOS and Android in the first quarter of 2027.',
  'public/pl/index.html': 'Na iOS i Androida w pierwszym kwartale 2027 roku.',
  'public/de/index.html': 'Kommt im ersten Quartal 2027 für iOS und Android.',
  'public/es/index.html': 'Llega a iOS y Android en el primer trimestre de 2027.',
};

describe('landing page', () => {
  it.each(Object.entries(LAUNCH))('%s announces the launch and has no sign-up', (path, text) => {
    const page = read(path);
    expect(page).toContain(`data-i18n="launch">${text}</p>`);
    expect(page).not.toMatch(/<form|<input|waitlist|\bbeta\b/i);
  });

  it('has no sign-up endpoint', () => {
    expect(existsSync('website/worker.js')).toBe(false);
    expect(read('wrangler.jsonc')).not.toMatch(/WAITLIST|worker\.js/);
  });
});
