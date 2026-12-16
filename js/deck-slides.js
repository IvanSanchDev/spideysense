// The results deck's slides (spec 9.2). buildSlides() turns a survey and its results into plain
// data (a title slide, one slide per question, an end slide) and drawSlide() turns one slide into
// DOM. Nothing here talks to the Worker or to the keyboard: views/deck.js does.
//
// A question nobody answered is a slide that says "No answers" (never empty bars), and its rating
// average is null (never NaN). A question's picture (spec 4.4, option A) tops the slide's left
// column, above the top 3, or above "No answers" when nobody answered.
import { h } from './dom.js';
import { picture } from './pictures.js';
import { chartFor, valueWords, ORDINAL, NO_ANSWERS } from './charts.js';
import { MAX_RATING } from './limits.js';
import { peopleCount, shortDate } from './survey-common.js';

const LINES = 12; // the classes line-0 to line-11 in app.css, one turn each
const END_TEXT = 'Thanks for answering';

// One top answer: its place, the answer, and how many (and how large a share) chose it.
const topOf = (tally) => tally.items
  .filter((item) => item.place)
  .sort((a, b) => a.place - b.place)
  .map((item) => ({ place: item.place, ordinal: ORDINAL[item.place], label: item.label, count: item.count, pct: item.pct }));

export function buildSlides(survey, results) {
  const questions = new Map((survey.questions || []).map((q) => [q.id, q]));
  const slides = [{
    kind: 'title',
    title: survey.title,
    summary: `${peopleCount(results.answered)} answered`,
    closedOn: survey.closed ? shortDate(survey.closed) : null,
  }];
  let number = 0;
  for (const tally of results.tallies) {
    const q = questions.get(tally.questionId);
    if (!q) continue;
    number += 1;
    const empty = !tally.answeredCount;
    slides.push({
      kind: 'question',
      number,
      text: q.text,
      imageId: q.imageId || null,
      tally,
      empty,
      top: empty ? [] : topOf(tally),
      average: !empty && typeof tally.average === 'number' ? tally.average : null,
    });
  }
  slides.push({ kind: 'end', text: END_TEXT });
  return slides;
}

// One slide as DOM. `showAs` is 'pct' or 'count'; `animate` asks the chart to grow in; `chart`
// draws it (the deck passes a chartCache, so the % / # switch does not lay a word cloud out again).
export function drawSlide(slide, { showAs, animate, chart = chartFor }) {
  if (slide.kind === 'title') {
    return h('div', { class: 'deck-title-slide' },
      h('p', { class: 'deck-title' }, slide.title),
      h('p', { class: 'deck-summary' }, slide.summary),
      slide.closedOn && h('p', { class: 'deck-closed' }, `Closed ${slide.closedOn}`));
  }
  if (slide.kind === 'end') {
    return h('div', { class: 'deck-end-slide' }, h('p', { class: 'deck-title' }, slide.text));
  }
  const heading = h('div', { class: 'deck-head' },
    h('p', { class: 'deck-number' }, `Question ${slide.number}`),
    h('h2', { class: 'deck-question' }, slide.text));
  const image = slide.imageId && picture(slide.imageId, { kind: 'deck', alt: `Picture for question ${slide.number}` });
  // Under the picture: the top answers (and a rating's average), or that nobody answered.
  const words = slide.empty
    ? h('p', { class: 'deck-empty' }, NO_ANSWERS)
    : [
      h('ol', { class: 'deck-top' }, slide.top.map((item, i) => h('li', { class: `deck-line line-${Math.min(i, LINES - 1)}` },
        h('span', { class: `deck-badge place-${item.place}` }, item.ordinal), ' ',
        h('span', { class: 'deck-label' }, item.label), ' ',
        h('span', { class: 'deck-value' }, valueWords(item, showAs))))),
      slide.average !== null && h('p', { class: 'deck-average' }, `Average ${slide.average} of ${MAX_RATING}`),
    ];
  const body = slide.empty && !image
    ? words
    : h('div', { class: 'deck-body' },
      h('div', { class: 'deck-side' }, image, words),
      !slide.empty && h('div', { class: 'deck-chart' }, chart(slide.tally, { showAs, animate, question: slide.text })));
  return h('div', { class: 'deck-question-slide' }, heading, body);
}
