import '../app/md.js';

const { bullet, bullets, listItem, headingColor, color } = globalThis.BlawgMD;
const ordinary = /^([-*]|\d+\.)[ \t]+/;
function lineParts(line) {
  const indent = /^[ \t]*/.exec(line)[0];
  const mark = ordinary.exec(line.slice(indent.length))?.[0] || '';
  const rest = line.slice(indent.length + mark.length);
  const custom = /^[-*]/.test(mark) && bullet(rest);
  return { indent, mark, custom, text: custom ? rest.slice(custom.prefix.length) : rest };
}

// Work on complete lines. An endpoint at the start of the next paragraph
// doesn't count as selecting it. Keep blank lines between paragraphs.
function editLines(value, start, end, transform) {
  const from = value.slice(0, start).lastIndexOf('\n') + 1;
  const through = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const next = value.indexOf('\n', through);
  const to = next < 0 ? value.length : next;
  const lines = value.slice(from, to).split('\n');
  const text = lines.map(line => {
    if (lines.length > 1 && !line.trim()) return line;
    return transform(line);
  }).join('\n');
  return { from, to, text, select: end !== start && !!text.trim() };
}

function withoutHeading(line) {
  const mark = /^#{1,6}[ \t]+/.exec(line);
  if (!mark) return line;
  const rest = line.slice(mark[0].length);
  return rest.slice(headingColor(rest)?.prefix.length || 0);
}

export function bulletEdit(value, start, end, style) {
  return editLines(value, start, end, line => {
    const { indent, text } = lineParts(line);
    return indent + (style ? '- ' + style + ' ' + withoutHeading(text) : text);
  });
}

export function headingEdit(value, start, end, level, tint) {
  if (level && (!Number.isInteger(level) || level < 1 || level > 6 || !color(tint))) throw Error('Invalid heading style.');
  return editLines(value, start, end, line => {
    if (!level) return withoutHeading(line);
    return '#'.repeat(level) + ' {' + tint + '} ' + withoutHeading(lineParts(line).text);
  });
}

export function nextBullet(value, caret) {
  const start = value.slice(0, caret).lastIndexOf('\n') + 1;
  const until = value.indexOf('\n', caret);
  const line = value.slice(start, until < 0 ? value.length : until);
  const { indent, mark, custom, text } = lineParts(line);
  if (!custom || caret < start + line.length - text.length) return null;
  if (!text.trim()) return { from: start, to: start + line.length, text: '' };
  return { from: caret, to: caret, text: '\n' + indent + mark + custom.prefix };
}

function apply(box, { from, to, text, select }) {
  box.focus();
  if (box.value.slice(from, to) === text) return;
  box.setRangeText(text, from, to, select ? 'select' : 'end');
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

function continueList(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  const box = event.currentTarget;
  if (box.selectionStart !== box.selectionEnd) return;
  const edit = nextBullet(box.value, box.selectionStart);
  if (!edit) return;
  event.preventDefault();
  apply(box, edit);
}

const select = (key, chosen) => '<select class="md-' + key + '" aria-label="' + (key === 'color' ? 'Color preset' : 'Bullet ' + key) + '">' +
  Object.keys(bullets[key]).map(k => '<option value="' + k + '"' + (k === chosen ? ' selected' : '') + '>' +
    (key === 'shape' ? bullets.shape[k] + ' ' : '') + k[0].toUpperCase() + k.slice(1) + '</option>').join('') +
    (key === 'color' ? '<option value="custom">Custom</option>' : '') + '</select>';

// Warn against both default papers. Leave the authored syntax and color intact.
export function contrastWarning(hex, theme) {
  if(!hex?.startsWith('#') || !color(hex))return '';
  function luminance(code) {
    const rgb=code.slice(1);
    const [r,g,b]=(rgb.length===3?rgb.replace(/./g,'$&$&'):rgb).match(/../g).map(pair=>{
      const c=parseInt(pair,16)/255;
      return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
    });
    return 0.2126*r+0.7152*g+0.0722*b;
  }
  const ink=luminance(hex);
  const low=Object.entries({dark:'#070809',light:'#f8f5ee'}).filter(([name,code])=>{
    if (theme && name!==theme) return false;
    const bg=luminance(code);
    return (Math.max(ink,bg)+0.05)/(Math.min(ink,bg)+0.05)<4.5;
  });
  return low.length?hex+' may be hard to read in '+low.map(([name])=>name).join(' and ')+' mode.':'';
}
export function contrastWarnings(text) {
  const colors=new Set();
  for(const line of text.split(/\r?\n/)) {
    const m=/^\s*(#{1,6}|[-*])\s+(.+)/.exec(line);
    if(m)colors.add((m[1][0]==='#'?headingColor:bullet)(m[2])?.color);
  }
  return [...colors].map(hex=>contrastWarning(hex)).filter(Boolean);
}

export function markdownTools(anchor, ...fields) {
  const key = document.createElement('details');
  key.className = 'md-key';
  key.innerHTML = '<summary>Headings, bullets &amp; Markdown key</summary>' +
    '<div class="md-controls md-palette">Color ' + select('color', 'orange') +
    '<input type="color" value="#ff6b35" aria-label="Choose custom color">' +
    '<input class="md-hex" aria-label="Custom hex color" autocomplete="off" spellcheck="false" value="#ff6b35" maxlength="7"></div>' +
    '<p class="md-warning" role="status" hidden></p>' +
    '<div class="md-controls md-style"><ul aria-hidden="true"></ul>' + select('shape', 'dot') + select('size', 'normal') +
    '<button type="button" class="alt md-add">Apply bullets</button><button type="button" class="ghost md-remove">Remove bullets</button></div>' +
    '<div class="md-controls md-style"><strong aria-hidden="true">Aa</strong>' +
    '<select aria-label="Heading level" class="md-level"><option value="1"># Heading</option><option value="2">## Subheading</option><option value="3">### Minor heading</option></select>' +
    '<button type="button" class="alt md-heading">Apply heading</button><button type="button" class="ghost md-plain">Remove heading</button></div>' +
    '<p>Style the current line or select several. Pick a color or paste its hex code. Enter continues a list. Enter on an empty bullet ends it.</p>' +
    '<dl><dt>Piece link</dt><dd>[words](piece:piece-id)</dd>' +
    '<dt><button type="button" class="md-web">Web link ↗</button></dt><dd>[words](https://example.org)</dd>' +
    '<dt>Picture</dt><dd>![alt text](img/name.jpg)</dd>' +
    '<dt>Emphasis</dt><dd>**bold** &nbsp; *italic* &nbsp; ==highlight== &nbsp; &#96;code&#96;</dd>' +
    '<dt>Heading</dt><dd># Heading &nbsp; ## {#ff784a} Subheading</dd>' +
    '<dt>New line</dt><dd>&gt; Quote &nbsp; ---</dd>' +
    '<dt>Lists</dt><dd>- Item &nbsp; 1. Item &nbsp; - {star #ff784a large} Item</dd></dl>' +
    '<p>Use the piece picker for IDs. Paste or drop a picture into the text to insert its file and edit the alt text.</p>';
  anchor.before(key);
  let active = fields[0];
  for (const field of fields) {
    field.addEventListener('focus', () => { active = field; });
    field.addEventListener('keydown', continueList);
  }
  const box = () => active.closest('[hidden]') ? fields[0] : active;
  const find = selector => key.querySelector(selector);
  const preset = find('.md-color'), picker = find('[type=color]'), hex = find('.md-hex');
  const tint = () => preset.value === 'custom' ? picker.value : preset.value;
  const style = () => '{' + find('.md-shape').value + ' ' + tint() + ' ' + find('.md-size').value + '}';
  function showWarnings() {
    const warning=find('.md-warning');
    const messages=new Set([hex.validity.valid?contrastWarning(tint()):'',...contrastWarnings(box().value)]);
    messages.delete('');
    warning.textContent=[...messages].join(' ');
    warning.hidden=!warning.textContent;
  }
  for(const field of fields)for(const event of ['input','focus'])field.addEventListener(event,()=>{
    if(key.open)showWarnings();
  });
  key.ontoggle=()=>{if(key.open)showWarnings();};
  function preview(target) {
    if (target === hex) {
      preset.value = 'custom';
      const code = hex.value.trim().replace(/^#/, '');
      if (/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(code))
        picker.value = '#' + (code.length === 3 ? code.replace(/./g, '$&$&') : code);
    } else if (target === picker) {
      preset.value = 'custom';
      hex.value = picker.value;
    } else if (target === preset && preset.value !== 'custom') {
      const css = color(preset.value);
      // Show the same resolved swatch as the marker, including inherited ink.
      const sample = find('strong');
      sample.style.color = css;
      const rgb = getComputedStyle(sample).color.match(/\d+/g);
      if (rgb?.length === 3) hex.value = picker.value = '#' + rgb.map(v=>Number(v).toString(16).padStart(2,'0')).join('');
    }
    const bad = preset.value === 'custom' && !/^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex.value.trim());
    hex.setCustomValidity(bad ? 'Enter three or six hex digits.' : '');
    hex.setAttribute('aria-invalid', String(bad));
    find('.md-heading').disabled = find('.md-add').disabled = bad;
    find('strong').style.color = color(tint());
    find('ul').innerHTML = listItem(style(), false, () => '');
    showWarnings();
  }
  // Changing a palette selection alone is not a manuscript edit.
  key.onchange = key.oninput = event => { event.stopPropagation(); preview(event.target); };
  preview();
  function restyle(edit, ...args) {
    const field = box();
    apply(field, edit(field.value, field.selectionStart, field.selectionEnd, ...args));
  }
  find('.md-add').onclick = () => restyle(bulletEdit, style());
  find('.md-remove').onclick = () => restyle(bulletEdit, '');
  find('.md-heading').onclick = () => restyle(headingEdit, Number(find('.md-level').value), tint());
  find('.md-plain').onclick = () => restyle(headingEdit, 0);
  find('.md-web').onclick = () => {
    const field = box(), from = field.selectionStart, to = field.selectionEnd;
    const url = prompt('Web address', 'https://')?.trim();
    if (!url) return;
    if (!/^https?:\/\/[^\s<>"()]+$/i.test(url)) return alert('Use a full web address. Encode parentheses as %28 and %29.');
    const words = (field.value.slice(from, to) || url).replace(/[\[\]\n]/g, ' ');
    apply(field, { from, to, text: '[' + words + '](' + url + ')' });
  };
}
