/**
 * A small XML reader: text in, a tree of elements out. It reads what notation programs write
 * as MusicXML (elements, attributes, text, comments, CDATA, a DOCTYPE, the five named
 * entities and numbered ones) and nothing more: no namespaces, no DTD, no validation.
 *
 * It exists because the parser of the score is a pure module and is tested in Node, where the
 * browser's DOMParser is not. Every element remembers where its start tag stands in the text,
 * so a caller can write into the file without printing it anew.
 *
 * Pure module: no DOM, no Web MIDI, no AudioContext.
 */

/**
 * @typedef {Object} XmlElement
 * @property {string} name
 * @property {Record<string, string>} attrs
 * @property {XmlElement[]} children   child elements, in the order of the file
 * @property {string} text             the element's own text, without that of its children
 * @property {number} start            where the `<` of its start tag stands in the source
 * @property {number} end              the place after the `>` of its start tag
 */

/** @type {Record<string, string>} */
const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** @param {string} text */
export function decodeEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, /** @type {string} */ body) => {
    if (body[0] !== '#') return NAMED[body] ?? whole;
    const code = body[1] === 'x' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const ATTRIBUTE = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/**
 * @param {string} source
 * @param {number} at
 */
function lineOf(source, at) {
  let line = 1;
  for (let i = source.indexOf('\n'); i !== -1 && i < at; i = source.indexOf('\n', i + 1)) line += 1;
  return line;
}

/**
 * The end of a tag that starts at `from`: the first `>` that is not inside a quoted value.
 * @param {string} source
 * @param {number} from
 */
function tagEnd(source, from) {
  let quote = '';
  for (let i = from; i < source.length; i += 1) {
    const c = source[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return i;
  }
  return -1;
}

/**
 * @param {string} source
 * @returns {XmlElement} the document's root element
 * @throws {Error} when the text is not well formed; the message names the line
 */
export function parseXml(source) {
  /** @type {XmlElement | null} */
  let root = null;
  /** @type {XmlElement[]} */
  const open = [];
  /** @param {number} at @param {string} what @returns {never} */
  const fail = (at, what) => {
    throw new Error(`line ${lineOf(source, at)}: ${what}`);
  };

  let at = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (at < source.length) {
    const lt = source.indexOf('<', at);
    const text = source.slice(at, lt === -1 ? source.length : lt);
    const top = open[open.length - 1];
    if (top) top.text += decodeEntities(text);
    else if (text.trim() !== '') fail(at, 'text outside the root element');
    if (lt === -1) break;

    if (source.startsWith('<!--', lt)) {
      const close = source.indexOf('-->', lt + 4);
      if (close === -1) fail(lt, 'a comment is not closed');
      at = close + 3;
    } else if (source.startsWith('<![CDATA[', lt)) {
      const close = source.indexOf(']]>', lt + 9);
      if (close === -1) fail(lt, 'a CDATA section is not closed');
      if (!top) fail(lt, 'text outside the root element');
      else top.text += source.slice(lt + 9, close);
      at = close + 3;
    } else if (source.startsWith('<?', lt)) {
      const close = source.indexOf('?>', lt + 2);
      if (close === -1) fail(lt, 'a processing instruction is not closed');
      at = close + 2;
    } else if (source.startsWith('<!', lt)) {
      // A DOCTYPE; one with definitions of its own carries them in square brackets.
      const gt = source.indexOf('>', lt);
      const bracket = source.indexOf('[', lt);
      const close = bracket !== -1 && bracket < gt ? source.indexOf(']>', bracket) + 1 : gt;
      if (gt === -1 || close <= 0) fail(lt, 'a declaration is not closed');
      at = close + 1;
    } else if (source[lt + 1] === '/') {
      const gt = source.indexOf('>', lt);
      if (gt === -1) fail(lt, 'a closing tag is not closed');
      const name = source.slice(lt + 2, gt).trim();
      const element = open.pop();
      if (!element) fail(lt, `</${name}> closes nothing`);
      else if (element.name !== name) fail(lt, `</${name}> closes <${element.name}>`);
      at = gt + 1;
    } else {
      const gt = tagEnd(source, lt + 1);
      if (gt === -1) fail(lt, 'a tag is not closed');
      const selfClosing = source[gt - 1] === '/';
      const inner = source.slice(lt + 1, selfClosing ? gt - 1 : gt);
      const name = /^[^\s/]+/.exec(inner)?.[0] ?? '';
      if (name === '') fail(lt, 'a tag without a name');
      /** @type {Record<string, string>} */
      const attrs = {};
      if (inner.length > name.length) {
        ATTRIBUTE.lastIndex = name.length;
        for (let match = ATTRIBUTE.exec(inner); match; match = ATTRIBUTE.exec(inner)) {
          attrs[/** @type {string} */ (match[1])] = decodeEntities(match[2] ?? match[3] ?? '');
        }
      }
      /** @type {XmlElement} */
      const element = { name, attrs, children: [], text: '', start: lt, end: gt + 1 };
      if (top) top.children.push(element);
      else if (root) fail(lt, 'a second root element');
      else root = element;
      if (!selfClosing) open.push(element);
      at = gt + 1;
    }
  }
  const unclosed = open[open.length - 1];
  if (unclosed) fail(unclosed.start, `<${unclosed.name}> is not closed`);
  if (!root) throw new Error('no element in the text');
  return root;
}

/**
 * The first child of that name.
 * @param {XmlElement | undefined} element
 * @param {string} name
 * @returns {XmlElement | undefined}
 */
export function child(element, name) {
  return element?.children.find((c) => c.name === name);
}

/**
 * Every child of that name.
 * @param {XmlElement | undefined} element
 * @param {string} name
 * @returns {XmlElement[]}
 */
export function childrenOf(element, name) {
  return element ? element.children.filter((c) => c.name === name) : [];
}

/**
 * The trimmed text of the first child of that name, or undefined when there is none.
 * @param {XmlElement | undefined} element
 * @param {string} name
 * @returns {string | undefined}
 */
export function textOf(element, name) {
  return child(element, name)?.text.trim();
}

/**
 * Every element of that name below `element`, at any depth, in the order of the file.
 * @param {XmlElement} element
 * @param {string} name
 * @param {XmlElement[]} [found]
 * @returns {XmlElement[]}
 */
export function descendants(element, name, found = []) {
  for (const c of element.children) {
    if (c.name === name) found.push(c);
    descendants(c, name, found);
  }
  return found;
}
