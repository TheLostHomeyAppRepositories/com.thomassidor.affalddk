/** The HTML-scraping providers on small made-up pages, laid out as the real ones, and the HTML helpers. */
import { describe, expect, it } from 'vitest';
import { HttpClient } from '../lib/affalddk/http';
import { findAll, parseHtml, textRaw, textStrip } from '../lib/affalddk/parsers/html';
import { AffaldKKAPI, AffaldOnlineWeb, RenoDjursAPI, WasteWatchAPI } from '../lib/affalddk/providers/scrapers';

const opts = (respond: (url: string) => string) => ({
  http: new HttpClient(async (url) => new Response(respond(String(url)))),
  tz: 'Europe/Copenhagen',
  today: () => '2026-12-11',
});

describe('HTML helpers', () => {
  const page = parseHtml('<div class="a  date"><p>One <b>two</b></p><script>x</script><!-- c --><style>y</style></div><div class="dates">no</div>');

  it('finds elements by tag and whole class name, in document order', () => {
    expect(findAll(page, 'div', 'date')).toHaveLength(1);
    expect(findAll(page, ['b', 'p']).map((e) => e.tagName)).toEqual(['p', 'b']);
    expect(findAll(undefined, 'p')).toEqual([]);
  });

  it('reads text without scripts, styles and comments', () => {
    const div = findAll(page, 'div')[0];
    expect(textRaw(div)).toBe('One two');
    expect(textStrip(div, '|')).toBe('One|two');
    expect(textStrip(undefined)).toBe('');
  });

  it('reads a very deeply nested page', () => {
    const deep = parseHtml(`${'<div>'.repeat(20_000)}<b>bottom</b>`);
    expect(textRaw(deep)).toBe('bottom');
    expect(findAll(deep, 'b')).toHaveLength(1);
  });
});

describe('scraped pages', () => {
  it('København: a date with its fractions', () => {
    const day = (date: string, ...fractions: string[]) => `<div class="calendar-waste-date"><div class="date">\n Mandag, ${date}\n${fractions.map((f) => `<span>${f}</span>\n`).join('')}</div></div>`;
    expect(AffaldKKAPI.scrape(day('14. December 2026', 'Restaffald', 'Papir') + day('21. December 2026', 'Glas'))).toEqual([
      { date: '14. december 2026', fraction: 'Restaffald' },
      { date: '14. december 2026', fraction: 'Papir' },
      { date: '21. december 2026', fraction: 'Glas' },
    ]);
  });

  it('RenoDjurs: rows with a next pickup', async () => {
    const api = new RenoDjursAPI(707, opts(() => `<table><tr><td>menu</td></tr></table>
      <table class="table table--compact"><thead><tr><th>Ordning</th><th>Næste tømningsdag</th></tr></thead>
      <tbody><tr><td> Restaffald </td><td>14-12-2026</td></tr><tr><td>Papir</td><td></td></tr><tr><td>one cell</td></tr></tbody></table>`));
    expect(await api.fetchRaw('1')).toEqual([{ Ordning: 'Restaffald', 'Næste tømningsdag': '14-12-2026' }]);
    await expect(new RenoDjursAPI(707, opts(() => '<p>down</p>')).fetchRaw('1')).rejects.toThrow('no pickup table');
  });

  it('AffaldOnline: only the outer table has the dates', async () => {
    const api = new AffaldOnlineWeb('silkeborg', opts(() => `<table><tr><td>22-12, 7-1</td><td><table><tr><td>Restaffald, Papir</td></tr></table></td></tr></table>`));
    expect(await api.fetchRaw('1')).toEqual([
      { Materiel: 'Restaffald', 'Tømningsdag': '2026-12-22' },
      { Materiel: 'Papir', 'Tømningsdag': '2026-12-22' },
    ]);
  });

  it('AffaldOnline: house numbers of an older install', async () => {
    const api = new AffaldOnlineWeb('silkeborg', opts((url) => (url.includes('husnrCal')
      ? '<select id="other"><option value="0">2</option></select><select id="SelHusNr"><option value="a1"> 2 <option value="a2">3</select>'
      : JSON.stringify([{ vejnavn: 'Testvej', postnr: '8600', Bynavn: 'Silkeborg' }]))));
    expect(await api.getAddressList('8600', 'Testvej', '2')).toEqual(['Testvej 2']);
  });

  it('Tønder: the first link after the first heading', async () => {
    const link = (html: string) => (new WasteWatchAPI(550, opts(() => html)) as any).getTonforUrl('Testvej', 2, 'A', '6270');
    expect(await link('<a href="/menu">m</a><h2>Datoer</h2><a>no link</a><p><a href="/feed?a=1&amp;b=2">f</a></p><a href="/x">x</a>')).toBe('/feed?a=1&b=2');
    expect(await link('<a href="/menu">m</a><h2>Datoer</h2>')).toBeUndefined();
  });
});
