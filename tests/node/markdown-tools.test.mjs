import test from 'node:test';
import assert from 'node:assert/strict';
import { bulletEdit, headingEdit, nextBullet, contrastWarning, contrastWarnings } from '../../blawg/editor/markdown-tools.js';
import { renderMarkdown } from '../../blawg/editor/markdown.js';
import { staticFiles } from '../../blawg/editor/static.js';
import * as M from '../../blawg/editor/model.js';

test('custom colors warn against the relevant paper without altering Markdown',()=>{
  assert.match(contrastWarning('#fff'),/light/);
  assert.equal(contrastWarning('#fff','dark'),'');
  assert.match(contrastWarning('#fff','light'),/light/);
  assert.match(contrastWarning('#0a0B0C'),/dark/);
  assert.equal(contrastWarning('teal'),'');
  const text='## {#fff} Heading\n\n- {arrow #111 large} Bullet\n- {arrow #111 large} Second';
  assert.equal(contrastWarnings(text).length,2);
  assert.equal(contrastWarnings('Ordinary text mentioning #fff').length,0);
  assert.match(globalThis.BlawgMD.render(text),/#111/);
});

const style = '{arrow teal large}';
const styled = '- ' + style + ' ';
const render = globalThis.BlawgMD.render;
const replace = (value, edit) => value.slice(0, edit.from) + edit.text + value.slice(edit.to);

test('restyling a selection preserves empty lines, indentation and the paragraph following it', () => {
  const source = 'Start\nOne\n  * Two\n\n- {dot ink normal} Three\nEnd';
  const edit = bulletEdit(source, source.indexOf('ne'), source.indexOf('End'), style);
  const result = replace(source, edit);
  assert.equal(result, 'Start\n' + styled + 'One\n  ' + styled + 'Two\n\n' + styled + 'Three\nEnd');
  assert.equal(replace(result, bulletEdit(result, edit.from, edit.from + edit.text.length, '')), 'Start\nOne\n  Two\n\nThree\nEnd');
  assert.deepEqual(bulletEdit('', 0, 0, style), { from: 0, to: 0, text: styled, select: false });
  assert.equal(replace('a\nb', bulletEdit('a\nb', 3, 3, style)), 'a\n' + styled + 'b');
});

test('Enter repeats the current marker and a second Enter ends a list', () => {
  const value = styled + 'First';
  const next = replace(value, nextBullet(value, value.length));
  assert.equal(next, value + '\n' + styled);
  assert.equal(replace(next, nextBullet(next, next.length)), value + '\n');
  assert.equal(nextBullet('ordinary text', 4), null);
  assert.equal(nextBullet('- standard', 10), null);
  assert.equal(nextBullet(value, 1), null);
});

test('reader, static page and editor share one marker renderer and preserve ordinary list semantics', () => {
  const body = '- Plain\n' + styled + '**Next**\n- {ring orange small} ==Last==\n1. First';
  const html = render(body);
  assert.equal(renderMarkdown(body), html);
  assert.match(html, /^<ul><li>Plain<\/li>/);
  assert.match(html, /→<\/span><\/span><strong>Next/);
  assert.match(html, /○<\/span><\/span><mark>Last/);
  assert.match(html, /<\/ul>\n<ol><li>First<\/li><\/ol>$/);
  const doc = M.docFromFiles({ pieces: [{ id: 'test', title: 'Example', state: 'live' }], bodies: { test: body } });
  const files = staticFiles(M.serialize(doc), render, '<!--plain:start--><!--plain:end-->');
  assert.ok(files['blawg/read/test.html'].includes(html));
  assert.ok(files['blawg/index.html'].includes(html));
});

test('unknown presets and injections render as escaped text without becoming CSS', () => {
  for (const style of ['{dot red small}', '{constructor teal normal}', '{star teal expression(url)}', '{ring blue large"><img>}']) {
    for (const renderer of [renderMarkdown, render]) {
      const html = renderer('- ' + style + ' text');
      assert.doesNotMatch(html, /style=|<img>/);
      assert.match(html, /^<ul><li>\{/);
    }
  }
  assert.match(render(styled + '[A](piece:sample)', { piece: () => '#p=sample' }), /class="plink"/);
});

test('headings and bullets accept RGB hex in the editor, reader and static files', () => {
  const body = '# {#09f} First\n## {#9a37AA} **Next**\n- {diamond #aaBB88 large} Item\n### {teal} Last';
  const html = render(body);
  assert.equal(renderMarkdown(body), html);
  assert.match(html, /<h2 style="color:#09f">First<\/h2>/);
  assert.match(html, /<h3 style="color:#9a37AA"><strong>Next<\/strong><\/h3>/);
  assert.match(html, /color:#aaBB88"><span style="font-size:1\.22em/);
  assert.match(html, /<h4 style="color:var\(--teal,#00d4aa\)">Last<\/h4>/);
  const doc = M.docFromFiles({ pieces:[{id:'test',title:'Test',state:'live'}],bodies:{test:body} });
  assert.ok(staticFiles(M.serialize(doc),render,'<!--plain:start--><!--plain:end-->')['blawg/read/test.html'].includes(html));
});

test('styles replace previous markers and preserve links, blank lines and continued custom colors', () => {
  const source = '# {blue} [Test](piece:demo)\n\n- {dot #123ABC large} Test\nEnd';
  const edit = headingEdit(source,0,source.indexOf('End'),2,'#4b8');
  const result = replace(source,edit);
  assert.equal(result,'## {#4b8} [Test](piece:demo)\n\n## {#4b8} Test\nEnd');
  assert.equal(replace(result,headingEdit(result,0,result.indexOf('End'),0)),'[Test](piece:demo)\n\nTest\nEnd');
  assert.equal(replace(result,bulletEdit(result,0,0,style)),styled+'[Test](piece:demo)\n\n## {#4b8} Test\nEnd');
  assert.equal(nextBullet(source,source.indexOf('\nEnd')).text,'\n- {dot #123ABC large} ');
  assert.equal(headingEdit('',0,0,1,'#4b8').text,'# {#4b8} ');
});

test('invalid heading and marker colors stay ordinary escaped Markdown', () => {
  for(const bad of ['#0000','#12345678','#fff;display:none','red','constructor','#fff"><img>','var(--orange)']) {
    for(const renderer of [render,renderMarkdown]){
      const html=renderer('## {'+bad+'} Test\n- {dot '+bad+' small} Hello');
      assert.doesNotMatch(html,/style=|<img>/);
      assert.match(html,/^<h3>\{/);
    }
  }
});
