import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import * as O from '../../blawg/editor/operator.js';

function small() {
  const d = M.docFromFiles({
    groups: [{ id: 'alpha', name: 'Alpha', order: 1 }, { id: 'beta', name: 'Beta', order: 2 }],
    pieces: [
      { id: 'one', title: 'One', desc: 'first', group: 'alpha', type: null, state: 'live', art: [], img: null, locked: false, body: true },
      { id: 'two', title: 'Two', desc: '', group: 'alpha', type: null, state: 'draft', art: [], img: null, locked: false, body: true },
      { id: 'vault', title: 'Vault', desc: '', group: 'beta', type: null, state: 'draft', art: [], img: null, locked: true, cipher: 'AAAA', body: false },
    ],
    connections: [], art: { library: [], assign: { piece: {}, type: {}, group: {} }, gallery: [] },
    site: { intro: 'Hello there.' }, sections: { intros: { alpha: 'About alpha.' } },
    bodies: { one: 'The river runs cold in spring.\n\nTools shape the hand that holds them.\n', two: 'A second piece about tools and rivers.\n' },
  });
  d._knownFiles = ['blawg/img/here.jpg'];
  return d;
}
// a fake Anthropic: plays back scripted assistant turns and records what it was sent
function script(turns) {
  const sent = [];
  const fetchFn = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const t = turns.shift();
    if (!t) throw new Error('script ran out');
    if (t.status) return { ok: false, status: t.status, statusText: 'x', json: async () => ({ error: { message: t.message || '' } }) };
    return { ok: true, status: 200, json: async () => ({ content: t.content, stop_reason: t.stop || (t.content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn'), usage: { input_tokens: 10, output_tokens: 5 } }) };
  };
  return { fetchFn, sent };
}
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const say = (text) => ({ type: 'text', text });

test('the tools read, search and edit the working copy, and refuse what the editor would refuse', () => {
  const s = O.createSession(small());
  assert.match(O.runTool(s, 'read', { targets: ['one', '@site', '@g:alpha'] }).text, /river runs cold[\s\S]*Hello there\.[\s\S]*About alpha\./);
  assert.match(O.runTool(s, 'read', { targets: ['vault'] }).text, /locked/);
  assert.match(O.runTool(s, 'search', { query: 'TOOLS' }).text, /one \(One\)[\s\S]*two \(Two\)/);
  assert.equal(O.runTool(s, 'edit_text', { target: 'one', find: 'not there', replace: 'x' }).isError, true);
  assert.match(O.runTool(s, 'edit_text', { target: 'two', find: 'e', replace: 'x' }).text, /appears \d+ times/);
  assert.equal(O.runTool(s, 'edit_text', { target: 'vault', find: 'a', replace: 'b' }).isError, true);
  const ok = O.runTool(s, 'edit_text', { target: 'one', find: 'cold in spring', replace: 'cold in $& winter' });
  assert.equal(ok.isError, false);
  assert.match(M.piece(s.doc, 'one').bodyText, /cold in \$& winter\./, 'the replacement is taken literally');
  O.runTool(s, 'edit_text', { target: '@site', find: 'Hello there.', replace: 'Hello.' });
  O.runTool(s, 'edit_text', { target: '@g:alpha', find: 'About', replace: 'On' });
  assert.equal(s.doc.site.intro, 'Hello.'); assert.equal(M.group(s.doc, 'alpha').intro, 'On alpha.');
  // structural ops: all or nothing
  const bad = O.runTool(s, 'change', { ops: [{ op: 'update', kind: 'piece', id: 'two', set: { state: 'live' } }, { op: 'update', kind: 'piece', id: 'nope', set: { title: 'x' } }] });
  assert.equal(bad.isError, true); assert.equal(M.piece(s.doc, 'two').state, 'draft');
  assert.equal(O.runTool(s, 'change', { ops: [{ op: 'update', kind: 'piece', id: 'two', set: { state: 'live', group: 'beta' } }] }).isError, false);
  assert.equal(M.piece(s.doc, 'two').group, 'beta');
  // pictures must exist or be attached
  assert.match(O.runTool(s, 'edit_text', { target: 'two', find: 'A second', replace: '![](img/ghost.jpg)\n\nA second' }).text, /ghost\.jpg.*not in the repo/);
  assert.equal(O.runTool(s, 'edit_text', { target: 'two', find: 'A second', replace: '![](img/here.jpg)\n\nA second' }).isError, false);
  // the collected ops replay on the starting document to the same result
  const replay = M.applyOps(small(), s.ops);
  assert.equal(replay.errorCount, 0);
  assert.deepEqual(M.serialize(replay.doc), M.serialize(s.doc));
  assert.equal(M.piece(small(), 'one').bodyText.includes('winter'), false, 'the starting document is untouched');
});

test('a command runs the tool loop, sends the key only to Anthropic, and keeps thinking blocks in the history', async () => {
  const s = O.createSession(small());
  const think = { type: 'thinking', thinking: '', signature: 'sig' };
  const { fetchFn, sent } = script([
    { content: [think, use('t1', 'read', { targets: ['one'] })] },
    { content: [use('t2', 'edit_text', { target: 'one', find: 'nope', replace: '' }), use('t3', 'change', { ops: [{ op: 'update', kind: 'piece', id: 'one', set: { title: 'Rivers' } }] })] },
    { content: [say('Renamed One to Rivers.')] },
  ]);
  const steps = [];
  const r = await O.runCommand(s, 'rename One to Rivers', { keys: { anthropic: 'sk-test' }, fetchFn, onStep: (x) => steps.push(x) });
  assert.deepEqual(r, { reply: 'Renamed One to Rivers.', changed: true });
  assert.equal(M.piece(s.doc, 'one').title, 'Rivers');
  assert.equal(sent[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent[0].headers['x-api-key'], 'sk-test');
  assert.equal(sent[0].headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(sent[0].body.model, 'claude-opus-5-5');
  assert.equal('tool_choice' in sent[0].body, false); assert.equal('thinking' in sent[0].body, false); assert.equal('temperature' in sent[0].body, false);
  assert.match(sent[0].body.messages[0].content, /one \| One \| alpha[\s\S]*rename One to Rivers/);
  assert.match(sent[0].body.system[0].text, /his hands, not his editor/);
  assert.deepEqual(sent[1].body.messages[1].content[0], think, 'thinking blocks go back unchanged');
  const results = sent[2].body.messages[4].content;
  assert.equal(results.length, 2, 'both tool results go back in one message');
  assert.equal(results[0].is_error, true); assert.equal(results[1].is_error, undefined);
  assert.deepEqual(steps, ['read "One"', 'update piece one']);
  // a follow-up continues the same session
  const again = script([{ content: [say('Which piece?')] }]);
  const r2 = await O.runCommand(s, 'also the other one', { keys: { anthropic: 'sk-test' }, fetchFn: again.fetchFn });
  assert.equal(r2.changed, false);
  assert.match(again.sent[0].body.messages.at(-1).content, /follow-up/);
});

test('errors from Anthropic are said plainly', async () => {
  const run = (turns) => O.runCommand(O.createSession(small()), 'x', { keys: { anthropic: 'k' }, fetchFn: script(turns).fetchFn });
  await assert.rejects(run([{ status: 401 }]), /refused the API key/);
  await assert.rejects(run([{ status: 429, message: 'credit' }]), /429/);
  await assert.rejects(run([{ status: 529 }]), /trouble/);
  await assert.rejects(run([{ content: [], stop: 'refusal' }]), /declined/);
  await assert.rejects(O.runCommand(O.createSession(small()), 'x', { keys: { anthropic: 'k' }, fetchFn: async () => { throw new TypeError('Failed to fetch'); } }), /Could not reach Anthropic/);
  await assert.rejects(O.runCommand(O.createSession(small()), 'x', {}), /No Anthropic API key/);
});

test('word check: moved and dictated words pass, invented words are flagged', () => {
  const before = small();
  const cmd = 'add "Water remembers the shape of the valley." to the end of One, and move the tools sentence to the top';
  const s = O.createSession(before);
  O.runTool(s, 'edit_text', { target: 'one', find: 'The river runs cold in spring.\n\nTools shape the hand that holds them.\n', replace: 'Tools shape the hand that holds them.\n\nThe river runs cold in spring.\n\nWater remembers the shape of the valley.\n' });
  let rv = O.review(before, s.doc, [cmd]);
  assert.equal(rv.length, 1); assert.deepEqual(rv[0].foreign, []);
  assert.ok(rv[0].segs.some((g) => g.t === '+'));
  // the model slips in its own sentence and a reworded title
  O.runTool(s, 'edit_text', { target: 'one', find: 'Water remembers', replace: 'In a sense, water always remembers' });
  O.runTool(s, 'change', { ops: [{ op: 'update', kind: 'piece', id: 'two', set: { title: 'A Meditation on Flow' } }] });
  rv = O.review(before, s.doc, [cmd]);
  const body = rv.find((r) => r.id === 'one'), title = rv.find((r) => r.id === 'two');
  assert.ok(body.foreign.some((f) => /In a sense/.test(f)), JSON.stringify(body.foreign));
  assert.equal(title.field, 'title'); assert.equal(title.foreign.length > 0, true);
  // link targets are not words: linking his own words to a piece is clean
  const s2 = O.createSession(before);
  O.runTool(s2, 'edit_text', { target: 'one', find: 'Tools shape', replace: '[Tools](piece:two) shape' });
  assert.deepEqual(O.review(before, s2.doc, ['link Tools in One to Two'])[0].foreign, []);
});

test('word diff keeps the text intact and is quick on a long body', () => {
  const a = Array.from({ length: 6000 }, (_, i) => `w${i % 97}`).join(' ');
  const b = a.replace('w5 w6 w7', 'w5 new words here w7');
  const t0 = Date.now(); const d = O.wordDiff(a, b);
  assert.ok(Date.now() - t0 < 1500);
  assert.equal(d.filter((g) => g.t !== '-').map((g) => g.s).join(''), b);
  assert.equal(d.filter((g) => g.t !== '+').map((g) => g.s).join(''), a);
  assert.deepEqual(O.wordDiff('same text', 'same text'), [{ t: '=', s: 'same text' }]);
});

test('OpenAI: the same tools through the Responses API, reasoning items passed back, nothing stored', async () => {
  const s = O.createSession(small());
  const sent = [];
  const turns = [
    { output: [{ type: 'reasoning', id: 'rs_1', encrypted_content: 'enc' }, { type: 'function_call', call_id: 'c1', name: 'read', arguments: '{"targets":["one"]}' }] },
    { output: [{ type: 'function_call', call_id: 'c2', name: 'edit_text', arguments: '{"target":"one","find":"nope","replace":""}' }, { type: 'function_call', call_id: 'c3', name: 'change', arguments: '{"ops":[{"op":"update","kind":"piece","id":"one","set":{"title":"Rivers"}}]}' }] },
    { output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Renamed One to Rivers.' }] }], status: 'completed' },
  ];
  const fetchFn = async (url, init) => { sent.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => turns.shift() }; };
  const r = await O.runCommand(s, 'rename One to Rivers', { keys: { openai: 'sk-oai', anthropic: 'sk-ant' }, model: 'gpt-6.2-sol', fetchFn });
  assert.deepEqual(r, { reply: 'Renamed One to Rivers.', changed: true });
  assert.equal(M.piece(s.doc, 'one').title, 'Rivers');
  assert.equal(sent[0].url, 'https://api.openai.com/v1/responses');
  assert.equal(sent[0].headers.authorization, 'Bearer sk-oai');
  assert.equal(JSON.stringify(sent[0]).includes('sk-ant'), false, 'the other provider\'s key is not sent');
  assert.equal(sent[0].body.store, false);
  assert.match(sent[0].body.instructions, /his hands, not his editor/);
  assert.deepEqual(sent[0].body.tools.map((t) => [t.type, t.name]), [['function', 'read'], ['function', 'search'], ['function', 'edit_text'], ['function', 'change']]);
  assert.deepEqual(sent[1].body.input.slice(1, 3).map((x) => x.type), ['reasoning', 'function_call']);
  assert.deepEqual(sent[1].body.input[3], { type: 'function_call_output', call_id: 'c1', output: sent[1].body.input[3].output });
  assert.match(sent[2].body.input.at(-2).output, /^ERROR: /);
  assert.equal(sent[2].body.input.at(-1).output, 'done');
  // a session stays with the provider it started on
  await assert.rejects(O.runCommand(s, 'more', { keys: { anthropic: 'k' }, model: 'claude-opus-5-5', fetchFn }), /model was changed/);
  // errors and missing keys name the provider
  const fail = (status) => O.runCommand(O.createSession(small()), 'x', { keys: { openai: 'k' }, model: 'gpt-6-luna', fetchFn: async () => ({ ok: false, status, statusText: '', json: async () => ({ error: { message: 'm' } }) }) });
  await assert.rejects(fail(401), /OpenAI refused the API key/);
  await assert.rejects(fail(404), /does not know the model "gpt-6-luna"/);
  await assert.rejects(O.runCommand(O.createSession(small()), 'x', { keys: { anthropic: 'k' }, model: 'gpt-6-luna' }), /No OpenAI API key/);
  await assert.rejects(O.runCommand(O.createSession(small()), 'x', { keys: { openai: 'k' }, model: 'gpt-6-luna', fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }) }) }), /declined/);
  assert.equal(O.providerOf('gpt-9-whatever'), 'openai'); assert.equal(O.providerOf('claude-future'), 'anthropic');
});
