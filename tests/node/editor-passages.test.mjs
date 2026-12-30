import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import * as O from '../../blawg/editor/operator.js';
import {publicDoc, privateRemainder} from '../../blawg/editor/private-publish.js';

function fixture() {
  const doc = M.docFromFiles({
    art: {
      library: [
        { id: 'Trees.Oak', kind: 'ascii', name: 'Oak', src: 'assets/ascii/catalog.js#Trees.Oak' },
        { id: 'photo', name: 'Photo', kind: 'img', src: 'blawg/art/pic.jpg' }
      ],
      gallery: ['Trees.Oak', 'photo'],
    },
    site: { intro: 'Hello.' },
  });
  doc._knownFiles = ['blawg/img/one.png'];
  return doc;
}
const site = (set) => ({ op: 'update', kind: 'site', set });
const caption = (value, id = 'Trees.Oak') => ({ op: 'update', kind: 'art', id, set: { caption: value } });

test('tag and format color pairs survive publication, Operator edits, rebase and reset', () => {
  const doc = fixture(), session = O.createSession(doc);
  const tagColors = { dark: '#FC9455', paper: '#9f420d' };
  const formatColors = { dark: '#4cbcc9', paper: '#006a5a' };
  const change = site({tagColors, formatColors});
  const result = O.runTool(session, 'change', {ops:[change]});
  assert.equal(result.isError, false, result.text);
  assert.match(O.siteIndex(session.doc), /#FC9455/);
  const published = publicDoc(doc, session.doc);
  const serialized = M.serialize(published).text;
  assert.deepEqual(M.privacyCheck(serialized), []);
  const saved = JSON.parse(serialized[M.PATHS.site]);
  assert.deepEqual(saved, {intro:'Hello.', tagColors, formatColors});
  assert.deepEqual(M.docFromFiles({site:saved}).site, published.site);
  assert.deepEqual(M.diff(doc, published).filter(e => e.kind === 'site').map(e => e.id), ['tagColors','formatColors']);
  const reset = M.applyOps(published, [site({tagColors:null})]).doc;
  assert.deepEqual(JSON.parse(M.serialize(reset).text[M.PATHS.site]), {intro:'Hello.', formatColors});
  assert.deepEqual(M.applyOps(published,privateRemainder(published, reset)).doc.site, reset.site);
  assert.equal(M.rebase(doc, published, [site({intro:'Another line.'})]).conflicts.length,0);
  assert.equal(M.rebase(doc, published, [site({tagColors:M.READER_COLORS.tagColors})]).conflicts[0].field,'tagColors');
});

test('invalid palette data cannot enter site settings, private notes or public CSS', () => {
  const doc = fixture();
  for (const key of ['tagColors','formatColors']) {
    for (const bad of [false, 42, [], '', {}, {dark:'#abcdef'}, {dark:'#fff', paper:'#444444'},
      {dark:'#112233', paper:'url(https://example.org)'}, {dark:'#112233',paper:'#334455',notes:'private'},
      {dark:['#112233'], paper:'#abcdef'}]) {
      assert.ok(M.applyOps(doc, [site({[key]:bad})]).errorCount);
      assert.throws(() => M.docFromFiles({site:{[key]:bad}}));
      assert.ok(M.privacyCheck({[M.PATHS.site]:JSON.stringify({[key]:bad})}).length);
    }
    assert.ok(M.privacyCheck({[M.PATHS.site]:JSON.stringify({[key]:null})}).length);
  }
});

test('existing data stays compact until a passage or caption is edited', () => {
  const doc = fixture(), text = M.serialize(doc).text;
  assert.deepEqual(JSON.parse(text[M.PATHS.site]), { intro: 'Hello.' });
  assert.equal('caption' in JSON.parse(text[M.PATHS.art]).library[0], false);
  assert.equal(M.siteText(doc.site, 'intro'), 'Hello.');
  assert.match(M.siteText(doc.site, 'tvIntro'), /drawn with text/);
  assert.match(M.siteText(doc.site, 'browseIntro'), /Core Collections/);
  assert.deepEqual(M.diff(doc, M.applyOps(doc, [site(M.SITE_DEFAULTS)]).doc), []);
  const edited = M.applyOps(doc, [site({ tvIntro: '', browseIntro: '*Start* here.' }), caption('The **oak**.'), caption('A photo.', 'photo')]);
  assert.equal(edited.errorCount, 0, JSON.stringify(edited.results));
  const saved = M.serialize(edited.doc).text;
  assert.deepEqual(M.privacyCheck(saved), []);
  const restored = M.docFromFiles({ art: JSON.parse(saved[M.PATHS.art]), site: JSON.parse(saved[M.PATHS.site]) });
  assert.equal(M.siteText(restored.site, 'tvIntro'), '');
  assert.equal(restored.site.browseIntro, '*Start* here.');
  assert.equal(restored.site.intro, 'Hello.');
  assert.equal(M.artItem(restored, 'Trees.Oak').caption, 'The **oak**.');
  assert.equal(M.artItem(restored, 'photo').caption, 'A photo.');
  assert.deepEqual(restored.art.gallery, doc.art.gallery);
  assert.deepEqual(M.diff(edited.doc, restored), []);
  assert.deepEqual(M.diff(doc, restored).map((row) => row.id).sort(), ['Trees.Oak', 'browseIntro', 'photo', 'tvIntro']);
});

test('Markdown imports edit one passage at a time and track embedded pictures', () => {
  const doc = fixture();
  const md = (header, body) => M.mdToChangeset('---\n' + header + '\n---\n\n' + body, doc).ops;
  const ops = [
    ...md('kind: site\nfield: tvIntro', '![1](img/one.png)'),
    ...md('kind: site\nfield: browseIntro', '![2](img/two.png)'),
    ...md('kind: art\nid: Trees.Oak', '![3](img/three.png)'),
  ];
  const trial = M.applyOps(doc, M.changeset(ops).ops);
  assert.equal(trial.errorCount, 0);
  assert.deepEqual(M.docTextImages(trial.doc).sort(), ['blawg/img/one.png', 'blawg/img/three.png', 'blawg/img/two.png']);
  assert.equal(trial.doc.site.tvIntro, '![1](img/one.png)');
  assert.equal(M.artItem(trial.doc, 'Trees.Oak').caption, '![3](img/three.png)');
  assert.throws(() => md('kind: site\nfield: featured', 'No'));
  assert.throws(() => md('kind: art\nid: Trees.Oak\nnotes: private', 'No'));
  assert.ok(M.applyOps(doc, md('kind: art\nid: missing', 'No')).errorCount);
  const remote = M.applyOps(doc, [site({ tvIntro: 'Changed.' }), caption('Changed.')]).doc;
  assert.deepEqual(M.rebase(doc, remote, ops).conflicts.map((c) => c.field), ['tvIntro', 'caption']);
});

test('site text and artwork caption gates reject malformed and private payloads', () => {
  const doc = fixture();
  for (const bad of [[], 1, null, { hidden: true }, '{"inventory":[]}', 'blawg.editorial/1']) {
    for (const op of [site({ tvIntro: bad }), site({ browseIntro: bad }), caption(bad)]) {
      assert.ok(M.applyOps(doc, [op]).errorCount);
    }
    assert.ok(M.privacyCheck({ [M.PATHS.site]: JSON.stringify({ browseIntro: bad }) }).length);
    assert.ok(M.privacyCheck({ [M.PATHS.art]: JSON.stringify({ library: [{ caption: bad }] }) }).length);
  }
});

test('Operator can read, search, change and review the three passage types independently', () => {
  const s = O.createSession(fixture());
  const run = (name, params) => {
    const result = O.runTool(s, name, params);
    assert.equal(result.isError, false, result.text);
    return result.text;
  };
  const targets = ['@tv', '@browse', '@art:Trees.Oak', '@art:photo'];
  for (const target of targets) assert.ok(O.siteIndex(s.doc).includes(target));
  assert.match(run('read', { targets }), /drawn with text[\s\S]*Core Collections/);
  run('edit_text', { target: '@tv', find: 'drawn with text', replace: 'made of letters' });
  run('change', { ops: [site({ browseIntro: 'Pick something.' }), caption('Beneath a tree.')] });
  run('edit_text', { target: '@art:Trees.Oak', find: 'tree', replace: 'cedar' });
  assert.match(run('search', { query: 'cedar' }), /@art:Trees.Oak/);
  assert.match(run('search', { query: 'made of letters' }), /@tv/);
  assert.match(run('search', { query: 'Pick something' }), /@browse/);
  assert.equal(s.doc.site.intro, 'Hello.');
  assert.equal(M.artItem(s.doc, 'photo').caption, undefined);
  assert.deepEqual(O.review(s.start, s.doc).map((row) => row.field).sort(), ['browseIntro', 'caption', 'tvIntro']);
  assert.ok(O.runTool(s, 'change', { ops: [caption('![Missing](img/missing.png)')] }).isError);
});
