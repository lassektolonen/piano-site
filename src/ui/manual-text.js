/**
 * The manual as the app shows it: `docs/USER_MANUAL.md` read into sections of paragraphs, lists
 * and tables (docs/UI.md §8, "The reference"). The file is the one source: what is read on the
 * repository's pages and what is read in the app cannot differ.
 *
 * It reads what the manual uses of Markdown and no more: headings, paragraphs, lists (one within
 * another, with further paragraphs in an item), tables, bold, italic, code and links. A mention
 * of a section (*§6*, and *§6, The click* where that is one of its headings) leads there.
 * tests/manual-text.test.js holds the manual to it.
 *
 * Pure module: no DOM.
 */

/**
 * @typedef {{ kind: 'text', text: string }
 *   | { kind: 'strong' | 'em' | 'code', parts: Inline[] }
 *   | { kind: 'link', href: string, parts: Inline[] }
 *   | { kind: 'ref', section: number, heading: string | null, parts: Inline[] }} Inline
 */

/**
 * @typedef {{ kind: 'p', parts: Inline[] }
 *   | { kind: 'h', text: string, id: string }
 *   | { kind: 'list', ordered: boolean, items: Block[][] }
 *   | { kind: 'table', head: Inline[][], rows: Inline[][][] }} Block
 */

/** @typedef {{ number: number, title: string, blocks: Block[] }} Section */
/** @typedef {{ title: string, intro: Block[], sections: Section[] }} Manual */

/** The words of a line, without what makes them bold, italic or a link. @param {readonly Inline[]} parts @returns {string} */
export const plain = (parts) => parts.map((part) => (part.kind === 'text' ? part.text : plain(part.parts))).join('');

/** A heading's name within its section. @param {string} text */
const idOf = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * A line of text with its bold, italic, code and links.
 * @param {string} text
 * @returns {Inline[]}
 */
export function inline(text) {
  /** What is open: its own parts, and how many stars close it. */
  const open = [{ stars: 0, parts: /** @type {Inline[]} */ ([]) }];
  const top = () => /** @type {{ stars: number, parts: Inline[] }} */ (open.at(-1));
  /** @param {string} more */
  const say = (more) => {
    const last = top().parts.at(-1);
    if (last?.kind === 'text') last.text += more;
    else if (more !== '') top().parts.push({ kind: 'text', text: more });
  };
  for (let i = 0; i < text.length; ) {
    const rest = text.slice(i);
    const code = /^`([^`]+)`/.exec(rest);
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
    const address = /^<(https?:[^>\s]+)>/.exec(rest);
    const stars = /^\*+/.exec(rest)?.[0].length ?? 0;
    if (code) {
      top().parts.push({ kind: 'code', parts: [{ kind: 'text', text: /** @type {string} */ (code[1]) }] });
      i += code[0].length;
    } else if (link) {
      top().parts.push({ kind: 'link', href: /** @type {string} */ (link[2]), parts: inline(/** @type {string} */ (link[1])) });
      i += link[0].length;
    } else if (address) {
      const href = /** @type {string} */ (address[1]);
      top().parts.push({ kind: 'link', href, parts: [{ kind: 'text', text: href.replace(/^https?:\/\/|\/$/g, '') }] });
      i += address[0].length;
    } else if (stars > 0) {
      const closes = i > 0 && !/[\s([“‘]/.test(/** @type {string} */ (text[i - 1]));
      let left = stars;
      while (closes && open.length > 1 && left >= top().stars) {
        const done = /** @type {{ stars: number, parts: Inline[] }} */ (open.pop());
        top().parts.push({ kind: done.stars === 2 ? 'strong' : 'em', parts: done.parts });
        left -= done.stars;
      }
      if (left >= 2) open.push({ stars: 2, parts: [] });
      if (left % 2 === 1) open.push({ stars: 1, parts: [] });
      i += stars;
    } else {
      const upTo = /[*`[<]/.exec(rest.slice(1));
      const end = upTo ? upTo.index + 1 : rest.length;
      say(rest.slice(0, end));
      i += end;
    }
  }
  // Stars that nothing closes are stars.
  while (open.length > 1) {
    const { stars, parts } = /** @type {{ stars: number, parts: Inline[] }} */ (open.pop());
    say('*'.repeat(stars));
    for (const part of parts) {
      if (part.kind === 'text') say(part.text);
      else top().parts.push(part);
    }
  }
  return open[0]?.parts ?? [];
}

const ITEM = /^( *)(-|\d+\.) +(.*)$/;

/** The cells of a table's line. @param {string} line */
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => inline(cell.trim()));

/**
 * @param {readonly string[]} lines
 * @returns {Block[]}
 */
function blocksOf(lines) {
  /** @type {Block[]} */
  const blocks = [];
  let i = 0;
  const at = () => lines[i] ?? '';
  while (i < lines.length) {
    const line = at();
    const [, indent = '', mark = ''] = ITEM.exec(line) ?? [];
    if (line.trim() === '') {
      i += 1;
    } else if (/^###+ /.test(line)) {
      const text = plain(inline(line.replace(/^#+ /, '')));
      blocks.push({ kind: 'h', text, id: idOf(text) });
      i += 1;
    } else if (mark !== '') {
      /** @type {string[][]} */
      const items = [];
      for (; i < lines.length; i += 1) {
        // After an empty line the list goes on if the next line is one of its own.
        const same = ITEM.exec(at() === '' ? (lines[i + 1] ?? '') : at());
        if (at() === '' && (same?.[1] === indent || (lines[i + 1] ?? '').startsWith(`${indent}  `))) {
          items.at(-1)?.push('');
          continue;
        }
        if (same && same[1] === indent && (same[2] === '-') === (mark === '-')) items.push([/** @type {string} */ (same[3])]);
        // What is set further in belongs to the item: a list of its own, or a further paragraph.
        else if (at().startsWith(`${indent}  `)) items.at(-1)?.push(at().slice(indent.length + 2));
        else break;
      }
      blocks.push({ kind: 'list', ordered: mark !== '-', items: items.map(blocksOf) });
    } else if (line.startsWith('|')) {
      const table = [];
      for (; at().startsWith('|'); i += 1) table.push(cells(at()));
      const [head = [], , ...rows] = table;
      blocks.push({ kind: 'table', head: head.some((cell) => cell.length > 0) ? head : [], rows });
    } else {
      blocks.push({ kind: 'p', parts: inline(line.trim()) });
      i += 1;
    }
  }
  return blocks;
}

/**
 * The mentions of sections made into ways there. *§6* leads to the section; where the words after
 * it, set in italic, are one of its headings, they lead to the heading with it.
 * @param {readonly Inline[]} parts
 * @param {(section: number, words: string) => string | null} headingOf   the heading's name, null where the section has none of those words
 * @returns {Inline[]}
 */
function withRefs(parts, headingOf) {
  /** @type {Inline[]} */
  const out = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = /** @type {Inline} */ (parts[i]);
    if (part.kind === 'link' || part.kind === 'code' || part.kind === 'ref') {
      out.push(part);
      continue;
    }
    if (part.kind !== 'text') {
      out.push({ ...part, parts: withRefs(part.parts, headingOf) });
      continue;
    }
    let from = 0;
    for (const found of part.text.matchAll(/§(\d+)(, $)?/g)) {
      const section = Number(found[1]);
      const next = found[2] ? parts[i + 1] : undefined;
      const heading = next?.kind === 'em' ? headingOf(section, plain(next.parts)) : null;
      if (found.index > from) out.push({ kind: 'text', text: part.text.slice(from, found.index) });
      const words = `§${section}`;
      if (heading !== null && next) {
        out.push({ kind: 'ref', section, heading, parts: [{ kind: 'text', text: `${words}, ` }, next] });
        i += 1;
        from = part.text.length;
      } else {
        out.push({ kind: 'ref', section, heading: null, parts: [{ kind: 'text', text: words }] });
        from = found.index + words.length;
      }
    }
    if (from < part.text.length) out.push({ kind: 'text', text: part.text.slice(from) });
  }
  return out;
}

/** The same blocks, each line of text put through `change`. @param {readonly Block[]} blocks @param {(parts: Inline[]) => Inline[]} change @returns {Block[]} */
const mapText = (blocks, change) =>
  blocks.map((block) => {
    if (block.kind === 'p') return { ...block, parts: change(block.parts) };
    if (block.kind === 'list') return { ...block, items: block.items.map((item) => mapText(item, change)) };
    if (block.kind === 'table') return { ...block, head: block.head.map(change), rows: block.rows.map((row) => row.map(change)) };
    return block;
  });

/**
 * The manual in its sections.
 * @param {string} markdown
 * @returns {Manual}
 */
export function readManual(markdown) {
  const [front = '', ...rest] = markdown.replace(/\r\n?/g, '\n').split(/^## /m);
  const lines = front.split('\n');
  const title = (lines.find((line) => line.startsWith('# ')) ?? '# Manual').slice(2).trim();
  const sections = rest.map((text) => {
    const [head = '', ...body] = text.split('\n');
    const [, number = '0', name = head] = /^(\d+)\. +(.*)$/.exec(head) ?? [];
    return { number: Number(number), title: plain(inline(name.trim())), blocks: blocksOf(body) };
  });
  /** @param {number} section @param {string} words */
  const headingOf = (section, words) => sections.find((one) => one.number === section)?.blocks.flatMap((block) => (block.kind === 'h' && block.text === words ? [block.id] : []))[0] ?? null;
  const linked = (/** @type {readonly Block[]} */ blocks) => mapText(blocks, (parts) => withRefs(parts, headingOf));
  return { title, intro: linked(blocksOf(lines.filter((line) => !line.startsWith('# ')))), sections: sections.map((one) => ({ ...one, blocks: linked(one.blocks) })) };
}
