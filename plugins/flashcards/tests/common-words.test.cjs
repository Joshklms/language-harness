'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { activate } = require('../src/backend.cjs');
const { WORD_COUNT, validateResult } = require('../src/common-words.cjs');
const flush = () => new Promise(resolve => setImmediate(resolve));
const words = prefix => ({ words: Array.from({ length: WORD_COUNT }, (_, i) => ({ word: `${prefix}${i}`, meaning: `${prefix} meaning ${i}`, example: `Uso ${prefix}${i}.`, translation: `I use ${i}.` })) });
const language = { target: { tag: 'es', name: 'Spanish' }, base: { tag: 'en', name: 'English' } };

function harness(t, { settings = { language }, sessions = [] } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'common-words-')), learning = path.join(directory, 'learning');
  fs.mkdirSync(learning); fs.writeFileSync(path.join(learning, 'settings.json'), JSON.stringify(settings));
  const handlers = new Map(), definitions = new Map(), tasks = [], waiting = new Map(), controller = new AbortController();
  activate({ dataDirectory: path.join(directory, 'data'), signal: controller.signal, events: { emit() {} }, cleanup() {}, handle: (name, fn) => handlers.set(name, fn),
    learning: { directory: learning, graph: () => ({ propositions: [], chains: [], sessions: {}, fileSources: {} }), listSessions: () => sessions, getSession: id => sessions.find(s => s.id === id) },
    inference: { catalog: async () => ({ slots: { cheap: { model: { provider: 'mock', id: 'cheap' } } }, models: [{ provider: 'mock', id: 'cheap', name: 'Mock', supportedLevels: [] }] }) },
    workers: { register: d => { definitions.set(d.id, d); return () => {}; }, list: () => tasks, get: id => tasks.find(x => x.id === id), subscribe: () => () => {}, cancel() {},
      wait: id => new Promise(resolve => waiting.set(id, resolve)),
      start(workerId, options) { const task = { id: `t${tasks.length}`, workerId, requestId: options.requestId, input: options.input, prompt: options.prompt, status: 'running' }; tasks.push(task); return task; } } });
  t.after(() => { controller.abort(); fs.rmSync(directory, { recursive: true, force: true }); });
  const call = async (name, input) => handlers.get(name)(input);
  const settle = async (status, result) => { const task = tasks.at(-1); if (result) definitions.get(task.workerId).validateResult(result, task); Object.assign(task, { status, result }); waiting.get(task.id)(); await flush(); };
  return { call, tasks, state: () => handlers.get('get-state')(), async collect() { await call('collect-mistakes'); await flush(); }, settle, async generate(result, requestId) {
    const plan = await call('preflight-words');
    await call('start-generation', { preflightId: plan.id, requestId }); await flush();
    const task = tasks.at(-1); definitions.get(task.workerId).validateResult(result, task);
    Object.assign(task, { status: 'succeeded', result }); waiting.get(task.id)(); await flush();
    return task;
  } };
}

test('words become reviewable two-way cards in one deck, and the next run excludes them', async t => {
  const h = harness(t);
  const first = await h.generate(words('uno'), 'r1');
  assert.deepEqual(first.input.existingWords, []);
  await h.call('create-deck', { name: 'Mine' });
  await h.call('create-card', { requestId: 'c1', deckId: h.state().decks[1].id, name: 'dog', question: 'dog?', answer: 'el perro' });
  const second = await h.generate(words('dos'), 'r2');
  assert.equal(second.input.existingWords.length, WORD_COUNT);
  assert.deepEqual(second.input.otherCards, ['dog? → el perro']);
  const state = h.state(), deck = state.decks[0];
  assert.equal(state.batch.status, 'completed'); assert.equal(state.batch.added, WORD_COUNT * 2);
  assert.equal(deck.name, 'Common words'); assert.equal(deck.propositionIds.length, WORD_COUNT * 2);
  const word = state.propositions.find(p => p.name === 'uno0');
  assert.equal(word.archived, false);
  assert.deepEqual(word.cues.map(c => [c.question, c.answer]), [
    ['How do you say **uno meaning 0** in Spanish?', '**uno0**'],
    ['What does **uno0** mean?\n\n*Uso uno0.*', '**uno meaning 0**\n\n*I use 0.*'],
  ]);
  assert.ok((await h.call('next-review', { deckIds: [deck.id] })).ticket);
});

test('the prompt carries learner answers from chats in the target language only, newest text first to survive the cap', async t => {
  const session = (id, updatedAt, target, messages) => ({ id, updatedAt, language: { ...language, target }, messages });
  const h = harness(t, { sessions: [
    session('old', '2026-01-01', language.target, [{ role: 'user', content: 'OLDEST' + 'x'.repeat(50000) }]),
    session('new', '2026-02-01', language.target, [
      { role: 'custom', customType: 'practice-thinking', content: 'La cama' },
      { role: 'assistant', content: [{ type: 'thinking', thinking: 'SECRET' }, { type: 'toolCall', name: 'conclude', arguments: { verdict: 'Correct, no hints' } }] },
      { role: 'toolResult', toolName: 'send_to_user', content: [{ type: 'text', text: 'NOISE' }] },
    ]),
    session('french', '2026-03-01', { tag: 'fr', name: 'French' }, [{ role: 'user', content: 'FRENCH' }]),
  ] });
  const { input } = await h.generate(words('uno'), 'r1');
  assert.match(input.transcript, /Learner: La cama/); assert.match(input.transcript, /Correct, no hints/);
  assert.doesNotMatch(input.transcript, /SECRET|NOISE|FRENCH|OLDEST/);
  assert.ok(input.transcript.length <= 40002);
});

test('the newest session supplies the language when settings have none, and no language is a clear error', async t => {
  const h = harness(t, { settings: {}, sessions: [{ id: 'a', updatedAt: '2026-01-01', language, messages: [] }] });
  assert.equal((await h.call('preflight-words')).language, 'Spanish');
  await assert.rejects(harness(t, { settings: {} }).call('preflight-words'), /Choose the language/);
});

test('validation rejects wrong counts, words already carded, repeats and ambiguous meanings', () => {
  const context = { input: { existingWords: ['La Casa'] } }, change = patch => { const r = words('uno'); Object.assign(r.words[1], patch); return r; };
  validateResult(words('uno'), context);
  assert.throws(() => validateResult({ words: words('uno').words.slice(1) }, context), /exactly 20/);
  assert.throws(() => validateResult(change({ word: 'la casa ' }), context), /already has/);
  assert.throws(() => validateResult(change({ word: 'UNO0' }), context), /repeated/);
  assert.throws(() => validateResult(change({ meaning: 'uno meaning 0' }), context), /share the meaning/);
  assert.throws(() => validateResult(change({ example: ' ' }), context), /nonblank example/);
});

const practice = (id, answer, outcome, extra = {}) => [
  { role: 'assistant', content: [{ type: 'toolCall', id: `p-${id}`, name: 'problem', arguments: { statement: `Statement ${id}` } }] }, { role: 'toolResult', toolCallId: `p-${id}`, toolName: 'problem', content: [] },
  { role: 'custom', customType: 'practice-thinking', content: answer },
  { role: 'assistant', content: [{ type: 'toolCall', id: `c-${id}`, name: 'conclude', arguments: { outcome, rung: null, missClass: null, verdict: `Verdict ${id}`, ...extra } }] }, { role: 'toolResult', toolCallId: `c-${id}`, toolName: 'conclude', content: [] },
];
const missed = word => ({ words: [{ word, meaning: `${word} meaning`, example: `Uso ${word}.`, translation: 'I use it.' }] });

test('missed practice problems become a "My mistakes" deck once, and clean ones are never sent', async t => {
  const session = { id: 's', updatedAt: '1', language, messages: [...practice('good', 'La cama', 'solved'), ...practice('hinted', 'El chek', 'solvedWithHints', { rung: 'R4' }), ...practice('closed', 'Nada', 'dismissed')] };
  const h = harness(t, { sessions: [session] });
  await h.collect();
  assert.equal(h.tasks.length, 1); assert.deepEqual(h.tasks[0].input.problemIds, ['s:c-hinted']);
  assert.match(h.tasks[0].input.transcript, /El chek[^]*Verdict hinted/); assert.doesNotMatch(h.tasks[0].input.transcript, /La cama|Nada/);
  await h.settle('succeeded', missed('la cuenta'));
  assert.deepEqual(h.state().decks.map(d => [d.name, d.propositionIds.length]), [['My mistakes', 1]]);
  await h.collect(); assert.equal(h.tasks.length, 1, 'a processed problem is not sent again');
  session.messages.push(...practice('later', 'La paragua', 'surrendered')); session.updatedAt = '2';
  await h.collect(); assert.deepEqual(h.tasks[1].input.problemIds, ['s:c-later']); assert.deepEqual(h.tasks[1].input.existingWords, ['la cuenta']);
  await h.settle('succeeded', { words: [] }); await h.collect();
  assert.equal(h.tasks.length, 2, 'no words is a finished result'); assert.equal(h.state().decks[0].propositionIds.length, 1);
});

test('a failing mistakes request stops after three attempts', async t => {
  const h = harness(t, { sessions: [{ id: 's', updatedAt: '1', language, messages: practice('a', 'El chek', 'movedOn') }] });
  for (let i = 0; i < 5; i++) { await h.collect(); if (h.tasks.at(-1).status === 'running') await h.settle('failed'); }
  assert.equal(h.tasks.length, 3); assert.deepEqual(h.state().decks, []);
});
