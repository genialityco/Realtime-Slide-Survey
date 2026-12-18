import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSlides, withWinners } from '../client/src/data/model.js';

const people = [
  { id: 'ana', text: 'Ana', image: '/ana.jpg' },
  { id: 'luis', text: 'Luis', image: '/luis.jpg' },
  { id: 'eva', text: 'Eva' },
];
const poll = (slideId, votes) => ({ slideId, options: people.map((p) => ({ ...p, votes: votes[p.id] ?? 0 })) });
const slide = {
  id: 'g',
  type: 'content',
  title: 'Ganador',
  body: 'Descripción',
  question: '¿Quiénes serán?',
  image: null,
  winners: { from: ['p1', 'p2', 'p3'] },
};

test('withWinners leaves the slide as is before any vote, and other slides always', () => {
  const polls = [poll('p1', {}), poll('p2', {}), poll('p3', {})];
  assert.equal(withWinners(slide, polls), slide);
  const plain = { id: 'x', type: 'content' };
  assert.equal(withWinners(plain, polls), plain);
});

test('withWinners shows each question winner once (one who won two questions appears once)', () => {
  const polls = [poll('p1', { ana: 2, luis: 1 }), poll('p2', { luis: 3 }), poll('p3', { ana: 1 })];
  const out = withWinners(slide, polls);
  assert.equal(out.question, '¡Los ganadores son Ana y Luis!');
  assert.deepEqual(
    out.winnerCards.map((c) => c.id),
    ['ana', 'luis'],
  );
  assert.equal(out.body, 'Pregunta 1: **Ana** · 2 votos\nPregunta 2: **Luis** · 3 votos\nPregunta 3: **Ana** · 1 voto');
});

test('withWinners includes ties and questions without votes', () => {
  const polls = [poll('p1', { ana: 1, eva: 1 }), poll('p2', {}), poll('p3', { ana: 4 })];
  const out = withWinners(slide, polls);
  assert.equal(out.question, '¡Los ganadores son Ana y Eva!');
  assert.deepEqual(out.winnerCards[1], { id: 'eva', text: 'Eva', image: null });
  assert.match(out.body, /Pregunta 1: \*\*Ana y Eva\*\* · 1 voto cada uno \(empate\)/);
  assert.match(out.body, /Pregunta 2: sin votos/);
  const solo = withWinners(slide, [poll('p1', { ana: 1 }), poll('p2', { ana: 2 }), poll('p3', {})]);
  assert.equal(solo.question, '¡Quien gana es Ana!');
});

test('normalizeSlides keeps the winners field of content slides only', () => {
  const [g, p] = normalizeSlides([
    { ...slide, style: {} },
    { id: 'p1', type: 'poll', question: '¿?', options: [{ text: 'A' }, { text: 'B' }], winners: { from: ['p1'] } },
  ]);
  assert.deepEqual(g.winners, { from: ['p1', 'p2', 'p3'] });
  assert.equal('winners' in p, false);
});
