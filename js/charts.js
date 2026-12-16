// Charts drawn by hand in SVG (spec 6.2, 9.1): horizontal bars and a word cloud. Pure drawing:
// a Tally in, an SVG element out, no requests and no routes. Geometry goes in SVG attributes;
// colors, fonts and the grow animation are classes in app.css (the CSP blocks style attributes).
// Also the words the charts and the deck share, a question's result card, and chartCache().
import { h, s, plural } from './dom.js';
import { MAX_RATING } from './limits.js';
import { picture } from './pictures.js';

export const NO_ANSWERS = 'No answers';
export const ORDINAL = { 1: '1st', 2: '2nd', 3: '3rd' };

// The words of an answer's value in the unit the chart shows: a share or a count of votes. The
// deck counts up from 0: `fraction` is how far (1 is the real number).
export function valueWords(item, showAs, fraction = 1) {
  return showAs === 'count' ? plural(Math.round(item.count * fraction), 'vote') : `${Math.round(item.pct * fraction)}%`;
}

const DELAYS = 12; // the classes delay-0 to delay-11 in app.css

// Two layouts. The SVG scales with its container, so on a phone a 600-unit chart would draw its
// 14-unit text at about 8 px: below this width the charts use a 360-unit layout, whose text stays
// about 13 px on a 375 px phone, with each bar's label on its own line above a full-width bar.
const NARROW_QUERY = '(max-width: 599px)';
const narrowScreen = () => Boolean(typeof window !== 'undefined' && window.matchMedia && window.matchMedia(NARROW_QUERY).matches);
const isNarrow = (options) => (options.narrow === undefined ? narrowScreen() : Boolean(options.narrow));

const WIDE = {
  width: 600,
  // Bars: badge, label, track and value side by side on one row.
  row: 34,
  labelLine: 17, // the label's middle, from the row's top: label and bar share the row's middle
  barLine: 17,
  barHeight: 20,
  badgeHeight: 20,
  labelX: 44,
  trackX: 250,
  trackWidth: 260, // leaves 90 units for the value, enough for "100 votes"
  labelChars: 26, // longer labels are cut with an ellipsis so they stay in their column
  labelFont: 14,
  badgeFont: 12,
  // Cloud
  cloudHeight: 360,
  maxFont: 56,
  midFont: 32,
};
const NARROW = {
  width: 360,
  // Bars: the badge and the label on one line, the track and the value on the line under it.
  row: 52,
  labelLine: 13, // the label line's middle, from the row's top
  barLine: 36, // the bar line's middle
  barHeight: 18,
  badgeHeight: 18,
  labelX: 44,
  trackX: 0,
  trackWidth: 266, // leaves 94 units for "500 votes" at the larger font
  labelChars: 36,
  labelFont: 15, // about 13 px in a phone's panel
  badgeFont: 13,
  cloudHeight: 300,
  maxFont: 40,
  midFont: 26,
};

// ---------- Bars ----------

const BADGE_WIDTH = 36;
const EMPTY_HEIGHT = 80;
const EMPTY_FONT = 18;

const delayClass = (i) => `delay-${Math.min(i, DELAYS - 1)}`;
const cut = (label, chars) => (label.length > chars ? `${label.slice(0, chars - 1)}\u2026` : label);

function frame(kind, tally, { question, animate }, width, height, ...children) {
  const name = question || 'Results';
  const summary = tally.answeredCount ? `${name}: ${plural(tally.answeredCount, 'answer')}` : `${name}: ${NO_ANSWERS}`;
  return s('svg', {
    class: `chart ${kind}${animate ? ' grow' : ''}`,
    viewBox: `0 0 ${width} ${height}`,
    width: '100%',
    role: 'img',
    'aria-label': summary,
  }, s('title', null, name), ...children);
}

function emptyChart(kind, tally, options) {
  const { width } = isNarrow(options) ? NARROW : WIDE;
  return frame(kind, tally, options, width, EMPTY_HEIGHT,
    s('text', { class: 'empty', x: width / 2, y: EMPTY_HEIGHT / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': EMPTY_FONT }, NO_ANSWERS));
}

// Nothing to draw: nobody answered, or (a cloud) no word was left to show.
const isEmpty = (tally) => !tally.answeredCount || !(tally.display === 'cloud' ? tally.cloud : tally.items).length;

export function barsChart(tally, options = {}) {
  const { showAs = 'pct', animate = false } = options;
  if (!tally.answeredCount || !tally.items.length) return emptyChart('bars', tally, { ...options, animate: false });
  const L = isNarrow(options) ? NARROW : WIDE;
  const rows = tally.items.map((item, i) => {
    const top = Boolean(item.place);
    const y = i * L.row;
    const labelMid = y + L.labelLine;
    const barMid = y + L.barLine;
    const width = Math.round((Math.min(item.pct, 100) / 100) * L.trackWidth * 100) / 100;
    return s('g', { class: 'row' },
      top && s('rect', { class: `badge place-${item.place}`, x: 0, y: labelMid - L.badgeHeight / 2, width: BADGE_WIDTH, height: L.badgeHeight, rx: 4 }),
      top && s('text', { class: `badge-text place-${item.place}`, x: BADGE_WIDTH / 2, y: labelMid, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': L.badgeFont }, ORDINAL[item.place]),
      s('text', { class: 'bar-label', x: L.labelX, y: labelMid, 'dominant-baseline': 'central', 'font-size': L.labelFont }, cut(item.label, L.labelChars)),
      s('rect', { class: 'track', x: L.trackX, y: barMid - L.barHeight / 2, width: L.trackWidth, height: L.barHeight, rx: 4 }),
      s('rect', { class: `bar${top ? ` top place-${item.place}` : ''} ${delayClass(i)}`, x: L.trackX, y: barMid - L.barHeight / 2, width, height: L.barHeight, rx: 4 }),
      s('text', { class: 'bar-value', x: L.width, y: barMid, 'text-anchor': 'end', 'dominant-baseline': 'central', 'font-size': L.labelFont }, valueWords(item, showAs)));
  });
  return frame('bars', tally, { ...options, animate }, L.width, tally.items.length * L.row, rows);
}

// ---------- Word cloud ----------

const MIN_FONT = 14;
const CHAR_WIDTH = 0.6; // the estimated width of a character, times the font size
const TOP_CHAR_WIDTH = 0.65; // bold top words run wider
const WORD_PAD = 4;
const SPIRAL_STEP = 0.25; // radians per try
const SPIRAL_GROW = 2.2; // pixels of radius per radian (the Archimedean spiral)
const SPIRAL_STRETCH = 1.6; // the spiral is wider than tall, like the box
const SHRINK_STEP = 0.85; // a top word with no room tries again this much smaller

const fontFor = (count, min, max, L) => (max === min ? L.midFont : Math.round(MIN_FONT + ((count - min) / (max - min)) * (L.maxFont - MIN_FONT)));

function overlaps(a, b) {
  return !(a.x1 + WORD_PAD <= b.x0 || b.x1 + WORD_PAD <= a.x0 || a.y1 + WORD_PAD <= b.y0 || b.y1 + WORD_PAD <= a.y0);
}

// The label and size a word is drawn at so it fits the chart's width: its own size when it fits,
// else smaller (not below MIN_FONT), else at MIN_FONT cut with an ellipsis. Never dropped here.
function fitWord(label, size, charWidth, width) {
  const fits = (text, at) => charWidth * at * text.length <= width;
  if (fits(label, size)) return { label, size };
  const shrunk = Math.max(MIN_FONT, Math.floor(width / (charWidth * label.length)));
  if (fits(label, shrunk)) return { label, size: shrunk };
  const chars = Math.max(1, Math.floor(width / (charWidth * MIN_FONT)));
  return { label: `${label.slice(0, chars - 1)}\u2026`, size: MIN_FONT };
}

// The first spot on the spiral from the center where the word's box lies inside the chart and
// touches no placed word; null when the spiral leaves the chart without finding one.
function place(label, size, charWidth, placed, L) {
  const w = charWidth * size * label.length;
  const cx = L.width / 2;
  const cy = L.cloudHeight / 2;
  const reach = Math.hypot(L.width, L.cloudHeight) / 2;
  for (let theta = 0; SPIRAL_GROW * theta <= reach * 1.2; theta += SPIRAL_STEP) {
    const r = SPIRAL_GROW * theta;
    const x = Math.round((cx + SPIRAL_STRETCH * r * Math.cos(theta)) * 10) / 10;
    const y = Math.round((cy + r * Math.sin(theta)) * 10) / 10;
    const box = { x0: x - w / 2, x1: x + w / 2, y0: y - size / 2, y1: y + size / 2 };
    if (box.x0 < 0 || box.x1 > L.width || box.y0 < 0 || box.y1 > L.cloudHeight) continue;
    if (!placed.some((p) => overlaps(box, p))) return { x, y, box };
  }
  return null;
}

export function wordCloud(tally, options = {}) {
  const { animate = false } = options;
  if (!tally.answeredCount || !tally.cloud.length) return emptyChart('cloud', tally, { ...options, animate: false });
  const L = isNarrow(options) ? NARROW : WIDE;
  const words = [...tally.cloud].sort((a, b) => b.count - a.count);
  const counts = words.map((w) => w.count);
  const [min, max] = [Math.min(...counts), Math.max(...counts)];
  const placed = [];
  const drawn = [];
  for (const word of words) {
    const charWidth = word.place ? TOP_CHAR_WIDTH : CHAR_WIDTH;
    const fitted = fitWord(word.label, fontFor(word.count, min, max, L), charWidth, L.width);
    const { label } = fitted;
    let { size } = fitted;
    let spot = place(label, size, charWidth, placed, L);
    // A word with a place (the top three) is never left out while a smaller size finds room.
    while (!spot && word.place && size > MIN_FONT) {
      size = Math.max(MIN_FONT, Math.floor(size * SHRINK_STEP));
      spot = place(label, size, charWidth, placed, L);
    }
    if (!spot) continue; // no room left for this one
    placed.push(spot.box);
    drawn.push(s('text', {
      class: `cloud-word c${(drawn.length % 3) + 1}${word.place ? ` top place-${word.place}` : ''} ${delayClass(drawn.length)}`,
      x: spot.x,
      y: spot.y,
      'font-size': size,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    }, label));
  }
  return frame('cloud', tally, { ...options, animate }, L.width, L.cloudHeight, drawn);
}

// ---------- Which one ----------

export function chartFor(tally, options = {}) {
  return tally.display === 'cloud' ? wordCloud(tally, options) : barsChart(tally, options);
}

// A chartFor that keeps the last chart drawn for each question and hands it back while what it
// shows is the same (the data, the layout, the question and, for bars, the unit), so a poll that
// finds nothing new for a question, or the deck's % / # switch on a word cloud, draws nothing
// again (a cloud's layout is the costly part). `animate` only sets the grow class on it. One
// cache per page: a chart element shows in one place at a time.
export function chartCache() {
  const kept = new Map(); // questionId -> { key, svg }
  return (tally, options = {}) => {
    const unit = tally.display === 'cloud' ? null : options.showAs || 'pct';
    const key = JSON.stringify([tally, isNarrow(options), unit, options.question || null]);
    const hit = kept.get(tally.questionId);
    if (hit && hit.key === key) {
      hit.svg.classList.toggle('grow', Boolean(options.animate) && !isEmpty(tally));
      return hit.svg;
    }
    const svg = chartFor(tally, options);
    kept.set(tally.questionId, { key, svg });
    return svg;
  };
}

// One question's result on a results page: its picture small (when it has one), its text, how
// many answered and a rating's average over its chart; `more` follows the chart (the Answers by
// person box). `chart` draws it (a chartCache, or chartFor).
export function resultCard(question, tally, { showAs, chart = chartFor }, ...more) {
  return h('section', { class: 'result' },
    h('div', { class: 'result-head' },
      question.imageId && picture(question.imageId, { kind: 'result' }), // alt '': the question's text follows
      h('h3', { class: 'result-title' }, question.text),
      h('span', { class: 'note' }, plural(tally.answeredCount, 'answer')),
      tally.type === 'rating' && tally.average !== null && h('span', { class: 'note' }, `Average ${tally.average} of ${MAX_RATING}`)),
    chart(tally, { showAs, animate: false, question: question.text }),
    more);
}
