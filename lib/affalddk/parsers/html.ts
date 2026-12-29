/** BeautifulSoup-compatible helpers on top of parse5. They don't recurse, so deeply nested pages can't overflow the stack. */
import { parse, type DefaultTreeAdapterTypes } from 'parse5';

export type Node = DefaultTreeAdapterTypes.Node;
export type Element = DefaultTreeAdapterTypes.Element;

/** Parse a page the way a browser without scripts does (so <noscript> content counts). */
export function parseHtml(html: string): Node {
  return parse(html, { scriptingEnabled: false });
}

/** The nodes below `root` in document order, without what is inside the elements `skip` picks. */
function* descendants(root: Node, skip?: (node: Node) => boolean): Generator<Node> {
  const stack: Node[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (skip?.(node)) continue;
    if (node !== root) yield node;
    if ('childNodes' in node) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
}

export function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name === name)?.value;
}

/** bs4 `node.find_all(tags, class_=className)` */
export function findAll(node: Node | undefined, tags: string | string[], className?: string): Element[] {
  if (!node) return [];
  const names = [tags].flat();
  const out: Element[] = [];
  for (const n of descendants(node)) {
    if (!('tagName' in n) || !names.includes(n.tagName)) continue;
    if (className && !(attr(n, 'class') ?? '').split(/\s+/).includes(className)) continue;
    out.push(n);
  }
  return out;
}

function texts(node: Node | undefined): string[] {
  if (!node) return [];
  const out: string[] = [];
  for (const n of descendants(node, (x) => x.nodeName === 'script' || x.nodeName === 'style')) {
    if ('value' in n) out.push(n.value);
  }
  return out;
}

/** bs4 `el.get_text(separator, strip=True)` */
export function textStrip(node: Node | undefined, separator = ''): string {
  return texts(node).map((s) => s.trim()).filter(Boolean).join(separator);
}

/** bs4 `el.get_text()` (no stripping) */
export function textRaw(node: Node | undefined): string {
  return texts(node).join('');
}

/** Element children that are tags with one of the given names (bs4 find_all(tags, recursive=False)) */
export function childTags(node: Node | undefined, tags: string | string[]): Element[] {
  if (!node || !('childNodes' in node)) return [];
  const names = [tags].flat();
  return node.childNodes.filter((c): c is Element => 'tagName' in c && names.includes(c.tagName));
}

/** Python urllib.parse.quote (safe='/') */
export function pyQuote(s: string): string {
  return encodeURIComponent(s).replace(/%2F/g, '/').replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** quote(s.encode('windows-1252')) */
export function pyQuoteCp1252(s: string): string {
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (/[A-Za-z0-9_.\-~/]/.test(ch)) out += ch;
    else if (code < 256) out += `%${code.toString(16).toUpperCase().padStart(2, '0')}`;
    else out += encodeURIComponent(ch);
  }
  return out;
}

export function htmlUnescape(s: string): string {
  return s.replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (_m, e: string) => {
    const l = e.toLowerCase();
    if (l === 'amp') return '&';
    if (l === 'lt') return '<';
    if (l === 'gt') return '>';
    if (l === 'quot') return '"';
    if (l === 'apos') return "'";
    if (l.startsWith('#x')) return String.fromCodePoint(parseInt(l.slice(2), 16));
    return String.fromCodePoint(parseInt(l.slice(1), 10));
  });
}
