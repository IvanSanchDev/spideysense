// The survey page's Results panel (spec 6.4): each question's chart (bars or word cloud, as set),
// the rating average, and on a named survey an "Answers by person" box under each question; the
// demo-answer buttons where the Worker allows them. The page redraws it when a poll finds new
// answers; the boxes left open stay open, and a question whose answers did not change keeps its
// chart (chartCache).
import { h, fill, plural, panel, btn, noteBox } from './dom.js';
import { chartCache, resultCard } from './charts.js';
import { confirmAction } from './confirm.js';
import { problemText, answerWords } from './survey-common.js';

const DEMO_COUNT = 20;

export function resultsPanel(ctx) {
  const { model, call } = ctx;
  const openIds = new Set(); // questions whose "Answers by person" box is open
  let demoAllowed = true; // false once the Worker says it has no demo answers (a 404)

  const chart = chartCache();
  const count = h('span', { class: 'band-count', 'aria-live': 'polite' });
  const { el: notice, say } = noteBox('results-notice');
  const toolsBox = h('div', { class: 'tools' });
  const listBox = h('div', { class: 'results' });

  async function demo(method) {
    say('');
    const res = await call(method, `/api/surveys/${model.survey.id}/demo`);
    if (!ctx.alive()) return;
    if (res.status === 404) {
      demoAllowed = false;
      draw();
      return;
    }
    if (!res.ok) say(problemText(res), 'warning');
    await ctx.reload();
  }

  async function clearDemo() {
    const yes = await confirmAction({
      title: 'Clear the demo answers?',
      message: `The ${DEMO_COUNT} made-up people and their answers are removed from this survey. This cannot be undone.`,
      confirmLabel: 'Clear',
    });
    if (yes) await demo('DELETE');
  }

  function byPerson(q, rows) {
    return h('details', { class: 'by-person', open: openIds.has(q.id), onToggle: (event) => {
      if (event.target.open) openIds.add(q.id);
      else openIds.delete(q.id);
    } },
    h('summary', {}, 'Answers by person'),
    rows.length
      ? h('ul', { class: 'row-list names' }, rows.map((r) => h('li', {}, h('span', { class: 'row-text' }, r.name), ' ', h('span', { class: 'by-person-answer' }, answerWords(q, r.value)))))
      : h('p', { class: 'note' }, 'Nobody has answered this yet.'));
  }

  function draw() {
    const r = model.results;
    const state = model.survey.state;
    if (!r) {
      count.textContent = '';
      fill(toolsBox);
      return fill(listBox, h('p', { class: 'note' }, 'Loading...'));
    }
    count.textContent = plural(r.answered, 'answer');
    fill(toolsBox,
      notice,
      r.demoCount > 0 && h('span', { class: 'note', id: 'demo-note' }, `Including ${plural(r.demoCount, 'demo answer')}`),
      demoAllowed && state === 'open' && r.demoCount === 0 && btn('Add demo answers', () => demo('POST'), { 'aria-describedby': 'results-notice' }),
      demoAllowed && r.demoCount > 0 && btn('Clear demo answers', clearDemo, { 'aria-describedby': 'demo-note' }));
    const people = r.byPerson ? new Map(r.byPerson.map((b) => [b.questionId, b.rows])) : null;
    return fill(listBox, model.questions.length ? r.tallies.map((tally) => {
      const q = model.questions.find((x) => x.id === tally.questionId);
      if (!q) return null;
      return resultCard(q, tally, { showAs: r.showAs, chart }, people && byPerson(q, people.get(q.id) || []));
    }) : h('p', { class: 'note' }, 'No questions.'));
  }

  return { el: panel('Results', { count }, toolsBox, listBox), draw };
}
