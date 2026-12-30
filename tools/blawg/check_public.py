#!/usr/bin/env python3
"""Privacy check for the public blawg (SCHEMA.md "Privacy"). Python 3 stdlib only.

    python3 tools/blawg/check_public.py                      check the repo
    python3 tools/blawg/check_public.py CHANGESET.json ...   also validate changeset files (.json or .md with front matter)
    python3 tools/blawg/check_public.py --selftest           prove each rule catches a planted problem (fake titles, temp dir)
    options: --root DIR (repo root, default: this script's repo)
             --reader-only (strict public release, including sparse title and preview records)

Fails (exit 1) if:
  a held title appears anywhere under blawg/ (or in a changeset),
  a .md under blawg/pieces/ has no piece with body:true, a filename is not plain, a .webp exists,
  the data files are malformed, or a changeset op is invalid.
Use --reader-only for the public build. Legacy authoring trees may still have seeds and drafts.

Held titles come from the private project files, which are never in the repo:
  $BLAWG_PRIVATE_DIR, else <repo>/content-private/ (gitignored symlink):
    content.json            held_titles, and titles of pieces marked held / never_public
    directory_seed.json     held_never_public (also looked for at ../map-prototype/web/ next to the private dir, or $BLAWG_SEED)
When none is available the held-title check is skipped (it says so) and every other check still runs.
Held titles are never printed; a hit names the file and the list position only.
"""
import json, os, re, sys, pathlib, unicodedata, tempfile, shutil
from urllib.parse import urlsplit, parse_qs

ROOT = pathlib.Path(__file__).resolve().parents[2]
TYPES = ['Principle', 'Question', 'Stance', 'Case study', 'Reaction', 'Log', 'Note', 'Door', 'Essay', 'Blog post', 'Video essay', 'Demonstration', 'Collection']
STATES = ['seed', 'draft', 'live']
CONN_STATES = ['draft', 'live']
SLUG = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
ART_ID = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]*$')
IMG = re.compile(r'^blawg/img/[a-z0-9]+(?:-[a-z0-9]+)*\.(jpg|png)$')
ART_IMG = re.compile(r'^blawg/art/[a-z0-9]+(?:-[a-z0-9]+)*\.(jpg|png)$')
ASCII = re.compile(r'^assets/ascii/[a-z0-9]+(?:-[a-z0-9]+)*\.js(?:#[A-Za-z0-9._-]+)?$')  # optional #Export.key into a catalog file
MD = re.compile(r'^blawg/pieces/([a-z0-9]+(?:-[a-z0-9]+)*)\.md$')
SEG = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]*$')  # no spaces or odd characters anywhere under blawg/; img/art/pieces are stricter (lowercase)
TEXT_EXT = {'.json', '.md', '.js', '.html', '.htm', '.css', '.txt', '.enc', '.svg', '.yml', '.yaml', '.xml', ''}
MAX_IMG = 400 * 1024
INV_SECTIONS = ('Recommendations & Favorites', 'Answers & Guides', 'Case Studies', 'Ideas & Arguments',
                'Thought Experiments', 'Experiments & Discoveries', 'Critiques & Reactions')
INV_FIELDS = {'id', 'title', 'section', 'order', 'state', 'body', 'planned', 'links', 'video', 'demo'}
INV_OPTIONAL = {'tags', 'question', 'textFormat', 'excerpt', 'previewOnly'}
PIECE_FIELDS = {'title', 'desc', 'group', 'type', 'state', 'body', 'img', 'art', 'tags', 'coreOrder', 'corePreview'}
SITE_TEXT = {'intro', 'tvIntro', 'browseIntro'}
SITE_COLORS = {'tagColors', 'formatColors'}
ART_FIELDS = {'name', 'kind', 'src', 'caption'}


def valid_color_pair(pair):
    return (isinstance(pair, dict) and set(pair) == {'dark', 'paper'} and
            all(isinstance(v, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', v) for v in pair.values()))


def norm(t):
    t = unicodedata.normalize('NFKC', t or '').lower()
    t = t.replace('&amp;', '&').replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    return re.sub(r'[^a-z0-9&]+', ' ', t).strip()


# ---------------------------------------------------------------- held titles
def held_titles(root):
    """Returns (titles, sources) - titles normalized, never printed."""
    env = os.environ.get('BLAWG_PRIVATE_DIR')
    pdir = pathlib.Path(env) if env else root / 'content-private'
    titles, sources = [], []
    def add(t):
        n = norm(t)
        if len(n) >= 4 and n not in titles: titles.append(n)
    cj = pdir / 'content.json'
    if cj.is_file():
        c = json.loads(cj.read_text(encoding='utf-8'))
        for t in c.get('held_titles') or []: add(t)
        for p in c.get('pieces') or []:
            if p.get('held') or p.get('never_public') or p.get('group') == 'held':
                add(p.get('title')); add(p.get('display_title'))
        sources.append('content.json')
    seeds = [pathlib.Path(os.environ['BLAWG_SEED'])] if os.environ.get('BLAWG_SEED') else []
    seeds += [pdir / 'directory_seed.json', pdir.resolve().parent / 'map-prototype' / 'web' / 'directory_seed.json'] if pdir.exists() else []
    for s in seeds:
        if s.is_file():
            d = json.loads(s.read_text(encoding='utf-8'))
            for h in d.get('held_never_public') or []:
                if isinstance(h, str): add(h)
                else: add(h.get('title')); add(h.get('display_title'))
            sources.append('directory_seed.json')
            break
    return titles, sources


def held_hits(text, titles):
    hay = ' ' + norm(text) + ' '
    return [i + 1 for i, t in enumerate(titles) if ' ' + t + ' ' in hay]


# ---------------------------------------------------------------- repo checks
def load_json(path, errs, dflt):
    if not path.is_file(): return dflt
    try: return json.loads(path.read_text(encoding='utf-8'))
    except Exception as e:
        errs.append(f'{path.name} is not valid JSON ({e})'); return dflt


def working_copy(text):
    """Detect a misplaced working document or a paste of its JSON, even without private title lists."""
    raw = text.replace(r'\"', '"').replace('&quot;', '"').replace(r'\/', '/')
    return bool(re.search(r'''blawg\.editorial/\d|investigations-private-\d|private\s+working\s+copy|<script[^>]*\bid\s*=\s*["']seed["']|["'](?:inventory|shortlist|editorNote|editorialNotes|sourceRefs|sourceIds|insideId|legacyId|pieceRegister|legacyBoard)["']\s*:|["']refs["']\s*:\s*\[\s*\d''', raw, re.I))


def positive_number(value):
    return type(value) in (int, float) and 0 < value <= sys.float_info.max


def check_metadata(row, public):
    errs = []
    if 'corePreview' in row and (public or row['corePreview'] is not None) and not isinstance(row['corePreview'], str):
        errs.append('invalid core preview')
    if 'coreOrder' in row and (public or row['coreOrder'] is not None) and not positive_number(row['coreOrder']):
        errs.append('invalid core order')
    if 'tags' in row:
        if not isinstance(row['tags'], list): return errs + ['tags must be a list']
        tags, seen = [], set()
        for item in row['tags']:
            if not isinstance(item, str): return errs + ['invalid tag']
            label = ' '.join(unicodedata.normalize('NFKC', item).split())
            if ',' in label or working_copy(label): return errs + ['invalid or private tag']
            if label and label.lower() not in seen:
                seen.add(label.lower())
                tags.append(label)
        if public and tags != row['tags']: errs.append('tags must be normalized')
    return errs


def media_url(url, video=False):
    if not isinstance(url, str): return False
    if not url: return True
    if re.search(r'[\s\\<>"\x00-\x1f]', url): return False
    try:
        u = urlsplit(url)
        if u.scheme != 'https' or not u.hostname or '@' in u.netloc: return False
        port = u.port
        if not video: return True
        if port not in (None, 443): return False
        if u.hostname == 'youtu.be':
            return bool(re.fullmatch(r'/[a-zA-Z0-9_-]{11}/?', u.path))
        if u.hostname not in ('www.youtube.com', 'youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'): return False
        if u.path == '/watch':
            values = parse_qs(u.query, keep_blank_values=True).get('v', [])
            return len(values) == 1 and bool(re.fullmatch(r'[a-zA-Z0-9_-]{11}', values[0]))
        return bool(re.fullmatch(r'/(?:shorts|embed|live)/[a-zA-Z0-9_-]{11}/?', u.path))
    except ValueError:
        return False


def check_entry(row, piece_ids, public):
    """In a published file every field is visible, whether the reader renders it or not."""
    if isinstance(row, dict) and (row.get('question') or row.get('previewOnly')):
        # Canonical reader rows omit manuscript and attachment keys. Older
        # checkouts may still use blank placeholders while being migrated.
        row = {'body': '', 'links': [], 'video': '', 'demo': '', **row}
    if not isinstance(row, dict) or set(row) - INV_OPTIONAL != INV_FIELDS: return ['unexpected or missing investigation fields']
    if not isinstance(row['id'], str) or not SLUG.fullmatch(row['id']): return ['invalid investigation id']
    if not isinstance(row['title'], str) or not row['title'].strip() or not isinstance(row['body'], str):
        return ['invalid investigation title or body']
    errs = check_metadata(row, public)
    if working_copy(json.dumps(row, ensure_ascii=False)): errs.append('private investigation material')
    if 'question' in row and type(row['question']) is not bool: errs.append('invalid question flag')
    if 'previewOnly' in row and type(row['previewOnly']) is not bool: errs.append('invalid preview flag')
    if row['section'] not in INV_SECTIONS: errs.append('unknown investigation section')
    if row['state'] not in ('live', 'draft') or public and row['state'] != 'live': errs.append('invalid or private investigation state')
    n = row['order']
    if not positive_number(n): errs.append('bad investigation order')
    if not isinstance(row.get('excerpt', ''), str) or (row.get('question') and row.get('excerpt', '').strip()):
        errs.append('invalid investigation preview')
    if row.get('textFormat', 'entry') not in ('entry', 'post', 'essay'):
        errs.append('invalid investigation text format')
    planned = row['planned']
    if not isinstance(planned, list) or any(k not in ('post', 'essay', 'video', 'short', 'demo') for k in planned) or len(planned) != len(set(planned)):
        errs.append('invalid planned formats')
    if not media_url(row['demo']) or not media_url(row['video'], video=True): errs.append('invalid investigation media URL')
    if not isinstance(row['links'], list): return errs + ['invalid investigation links']
    seen = set()
    for link in row['links']:
        if (not isinstance(link, dict) or set(link) != {'id', 'label', 'kind'} or not isinstance(link['label'], str) or not link['label'].strip()
                or link['kind'] not in ('post', 'essay', 'related') or not isinstance(link['id'], str)
                or link['id'] not in piece_ids or link['id'] in seen):
            errs.append('invalid, unavailable or duplicate investigation link')
        else: seen.add(link['id'])
    content = row['body'].strip() or seen or row['video'] or row['demo']
    if row.get('question') and (content or row['body'] or row.get('excerpt')): errs.append('title-only question has content')
    if row.get('previewOnly'):
        if content or row['body'] != '' or 'question' in row or 'textFormat' in row:
            errs.append('private content in preview-only entry')
        if not isinstance(row.get('excerpt'), str) or not row['excerpt'].strip():
            errs.append('empty entry preview')
    if row['state'] == 'live' and not (row.get('question') or row.get('previewOnly') or content): errs.append('empty live investigation')
    return errs


def unlisted_links(text, visible):
    return any(pid not in visible for pid in re.findall(r'\]\(piece:([a-z0-9-]+)\)', text))


def check_investigations(page, live):
    if (not isinstance(page, dict) or set(page) != {'intro', 'entries'} or not isinstance(page['intro'], str)
            or not isinstance(page['entries'], list)): return ['invalid investigations.json structure']
    seen, errs = set(), []
    if working_copy(page['intro']): errs.append('private investigation material in intro')
    if unlisted_links(page['intro'], live): errs.append('investigations.json: unavailable intro link')
    for i, row in enumerate(page['entries'], 1):
        bad = check_entry(row, live, public=True)
        if not bad:
            if row['id'] in seen: bad.append('duplicate investigation id')
            if unlisted_links(row.get('body', ''), live) or unlisted_links(row.get('excerpt', ''), live): bad.append('unavailable inline piece link')
            seen.add(row['id'])
        errs.extend(f'investigations.json entry {i}: {reason}' for reason in bad)
    return errs


def check_repo(root, titles):
    errs = []
    blawg = root / 'blawg'
    # .webp anywhere, plain filenames under blawg/
    for p in root.rglob('*'):
        if '.git' in p.parts or 'node_modules' in p.parts: continue
        if p.is_file() and p.suffix.lower() == '.webp': errs.append(f'.webp file: {p.relative_to(root)}')
        if 'content-private' in p.relative_to(root).parts: continue
        if p.is_file() and p.suffix.lower() in ('.htm', '.html', '.json', '.md', '.txt') and working_copy(p.read_text(encoding='utf-8', errors='replace')):
            errs.append(f'private investigation material in {p.relative_to(root)}')
    files = [p for p in blawg.rglob('*') if p.is_file()] if blawg.is_dir() else []
    for p in files:
        rel = p.relative_to(root).as_posix()
        if not all(SEG.match(s) for s in rel.split('/')): errs.append(f'filename is not plain: {rel}')
        elif rel.startswith('blawg/img/') and not IMG.match(rel): errs.append(f'filename is not plain (blawg/img/<name>.jpg|png): {rel}')
        elif rel.startswith('blawg/art/') and not ART_IMG.match(rel): errs.append(f'filename is not plain (blawg/art/<name>.jpg|png): {rel}')
        elif rel.startswith('blawg/pieces/') and not MD.match(rel): errs.append(f'filename is not plain (blawg/pieces/<id>.md): {rel}')
        if (rel.startswith('blawg/img/') or rel.startswith('blawg/art/')) and p.stat().st_size > MAX_IMG: errs.append(f'image over 400KB: {rel}')
        if titles and p.suffix.lower() in TEXT_EXT:
            for i in held_hits(p.read_text(encoding='utf-8', errors='replace'), titles): errs.append(f'held title #{i} appears in {rel}')
        if titles:
            for i in held_hits(rel.replace('/', ' '), titles): errs.append(f'held title #{i} appears in the path {rel}')
    data = blawg / 'data'
    pieces = load_json(data / 'pieces.json', errs, [])
    conns = load_json(data / 'connections.json', errs, [])
    art = load_json(data / 'art.json', errs, None)
    groups = load_json(data / 'groups.json', errs, [])
    byid = {}
    if not isinstance(pieces, list): errs.append('pieces.json must be a list'); pieces = []
    for p in pieces:
        if not isinstance(p, dict): errs.append('pieces.json: invalid piece'); continue
        pid = p.get('id')
        if not isinstance(pid, str) or not SLUG.match(pid): errs.append(f'pieces.json: bad id {pid!r}'); continue
        if pid in byid: errs.append(f'pieces.json: duplicate id {pid}')
        if pid == 'investigations': errs.append('pieces.json: investigations is a reserved id')
        byid[pid] = p
        if p.get('state') not in STATES: errs.append(f'pieces.json: bad state {p.get("state")!r} for {pid}')
        if 'bodyText' in p: errs.append(f'pieces.json: {pid} carries bodyText (private field)')
        if set(p) - PIECE_FIELDS - {'id', 'locked', 'cipher'}: errs.append(f'pieces.json: unexpected field for {pid}')
        errs += [f'pieces.json: {pid} {e}' for e in check_metadata(p, True)]
        if p.get('type') is not None and p.get('type') not in TYPES: errs.append(f'pieces.json: bad type {p.get("type")!r} for {pid}')
        if p.get('img') is not None and not IMG.match(str(p.get('img'))): errs.append(f'pieces.json: bad img filename for {pid}')
        if p.get('body') and not (blawg / 'pieces' / f'{pid}.md').is_file() and not p.get('locked'): errs.append(f'pieces.json: {pid} says body:true but blawg/pieces/{pid}.md is missing')
    gids = {g.get('id') for g in groups} if isinstance(groups, list) else set()
    for g in groups if isinstance(groups, list) else []:
        if 'hidden' in g and g['hidden'] is not True: errs.append(f'groups.json: {g.get("id")} hidden must be true or absent')
    if (data / 'investigations.json').is_file():
        visible = {g['id'] for g in groups if not g.get('hidden')} if isinstance(groups, list) else set()
        live = {pid for pid, p in byid.items() if p.get('state') == 'live' and (p.get('group') is None or p.get('group') in visible)}
        errs += check_investigations(load_json(data / 'investigations.json', errs, None), live)
    if (data / 'site.json').is_file():
        site = load_json(data / 'site.json', errs, {})
        if (not isinstance(site, dict) or set(site) - SITE_TEXT - SITE_COLORS or
                any(not isinstance(site[k], str) for k in SITE_TEXT & site.keys())):
            errs.append('site.json must be an object with Markdown passages and optional reader colors')
        elif any(not valid_color_pair(site[k]) for k in SITE_COLORS & site.keys()):
            errs.append('site.json reader colors must have dark and paper values in #RRGGBB format')
        elif any(working_copy(site[k]) for k in SITE_TEXT & site.keys()):
            errs.append('site.json: private editorial material')
    if (data / 'featured.json').is_file():
        feat = load_json(data / 'featured.json', errs, {})
        if not isinstance(feat, dict) or set(feat) - {'pieces'} or not isinstance(feat.get('pieces', []), list) or any(not isinstance(i, str) or i not in byid for i in feat.get('pieces', [])): errs.append('featured.json must be {"pieces": [<piece ids that exist>]}')
    for p in byid.values():
        if gids and p.get('group') is not None and p.get('group') not in gids: errs.append(f'pieces.json: unknown group {p.get("group")!r} for {p["id"]}')
    for f in (blawg / 'pieces').glob('*.md') if (blawg / 'pieces').is_dir() else []:
        q = byid.get(f.stem)
        if not q or not q.get('body') or q.get('locked'):
            errs.append(f'blawg/pieces/{f.name} has no piece with body:true in pieces.json')
    if not isinstance(conns, list): errs.append('connections.json must be a list'); conns = []
    for c in conns:
        if c.get('state') not in CONN_STATES: errs.append(f'connections.json: bad state for {c.get("id")}')
        ends = c.get('ends') or []
        if len(ends) < 2: errs.append(f'connections.json: {c.get("id")} has fewer than 2 ends')
        for e in ends:
            if e not in byid: errs.append(f'connections.json: {c.get("id")} points at {e!r}, which is not in pieces.json')
        quotes = c.get('quotes') or {}
        if not isinstance(quotes, dict): errs.append(f'connections.json: {c.get("id")} quotes must be an object'); quotes = {}
        for pid, q in quotes.items():
            md = blawg / 'pieces' / f'{pid}.md'
            if pid not in ends: errs.append(f'connections.json: {c.get("id")} has a quote for {pid!r}, which is not an end')
            elif not isinstance(q, str) or not q.strip(): errs.append(f'connections.json: {c.get("id")} quote for {pid!r} is empty')
            elif not md.is_file():
                errs.append(f'connections.json: {c.get("id")} anchors a passage in {pid!r}, which has no body file')
            elif q not in md.read_text(encoding='utf-8'):
                errs.append(f'connections.json: {c.get("id")} quote for {pid!r} is not found verbatim in its body')
    if art is not None:
        if not isinstance(art, dict) or not isinstance(art.get('library'), list):
            return errs + ['art.json: expected a library of artwork']
        for a in (art.get('library') or []):
            if not isinstance(a, dict) or set(a) - ART_FIELDS - {'id'}:
                errs.append('art.json: invalid or unknown artwork field')
                continue
            if not isinstance(a.get('caption', ''), str): errs.append('art.json: caption must be Markdown text')
            elif working_copy(a.get('caption', '')): errs.append('art.json: private editorial material')
            src = str(a.get('src'))
            if a.get('kind') == 'ascii' and not ASCII.match(src): errs.append(f'art.json: bad ascii src {src!r}')
            if a.get('kind') == 'img' and not ART_IMG.match(src): errs.append(f'art.json: bad art filename {src!r}')
            if (ASCII.match(src) or ART_IMG.match(src)) and not (root / src.split('#')[0]).is_file(): errs.append(f'art.json: {src} does not exist')
        for pid in ((art.get('assign') or {}).get('piece') or {}):
            if pid not in byid: errs.append(f'art.json: assign.piece names {pid!r}, which is not in pieces.json')
    return errs


# ---------------------------------------------------------------- changesets
def parse_front_matter(text):
    m = re.match(r'^﻿?---\r?\n(.*?)\r?\n---\r?\n?(.*)$', text, re.S)
    if not m: raise ValueError('a .md changeset needs a front-matter header between --- lines')
    meta = {}
    for line in m.group(1).splitlines():
        if not line.strip() or line.strip().startswith('#'): continue
        k = re.match(r'^([A-Za-z_]+)\s*:\s*(.*)$', line)
        if not k: raise ValueError(f'cannot read header line {line!r}')
        v = k.group(2).strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in '"\'': v = v[1:-1]
        meta[k.group(1).lower()] = None if v in ('', 'null') else v
    return meta, m.group(2)


def slug(title):
    text = unicodedata.normalize('NFKD', title or '').lower().replace("'", '').replace('’', '').replace(chr(96), '')
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')[:64].rstrip('-') or 'piece'


def promote_entry(op, entries, pieces, groups, bodies):
    key, options = op.get('id'), op.get('set', {})
    if not isinstance(key, str) or key not in entries: return ['unknown investigation id']
    if (set(op) - {'kind', 'op', 'id', 'set'} or not isinstance(options, dict)
            or set(options) - {'pieceId', 'title', 'group', 'kind', 'keep', 'tags', 'coreOrder'}): return ['unknown promotion field']
    invalid = check_metadata(options, False)
    if invalid: return invalid
    if options.get('kind', 'essay') not in ('post', 'essay'): return ['bad promotion format']
    if options.get('group') is not None and options['group'] not in groups: return ['bad promotion group']
    entry = entries[key]
    target = options.get('pieceId')
    if 'pieceId' in options and (not isinstance(target, str) or not SLUG.fullmatch(target)): return ['bad promotion id']
    title = options.get('title', pieces.get(target, {}).get('title', entry['title']))
    if not isinstance(title, str) or not title.strip(): return ['bad promotion title']
    same = [pid for pid, p in pieces.items() if norm(p.get('title')) == norm(title)]
    if len(same) > 1 or (same and target in pieces and target not in same): return ['ambiguous promotion target']
    if same: target = same[0]
    if not target:
        target, n = slug(title), 2
        while target in pieces:
            target, n = f'{slug(title)}-{n}', n + 1
    seed = pieces.get(target)
    if target == 'investigations' or seed and (seed.get('state') != 'seed' or seed.get('locked') or bodies.get(target, '').strip()):
        return ['promotion would overwrite an existing piece or reserved path']
    body = entry.get('body', '').strip()
    if not body: return ['empty promotion']
    if 'keep' in options:
        keep, paragraphs = options['keep'], re.split(r'\r?\n(?:[ \t]*\r?\n)+', body)
        if type(keep) is not int or not 0 <= keep < len(paragraphs): return ['invalid paragraph count for promotion']
        entry['body'], body = '\n\n'.join(paragraphs[:keep]), '\n\n'.join(paragraphs[keep:])
    pieces[target] = {'id': target, 'title': title, 'group': options.get('group'), 'state': 'draft'}
    bodies[target] = body
    return []


def change_investigation(op, entries, pieces, public):
    action, fields = op['op'], op.get('set')
    if op['kind'] == 'investigations':
        if (action != 'update' or set(op) != {'op', 'kind', 'set'} or not isinstance(fields, dict)
                or set(fields) != {'intro'} or not isinstance(fields['intro'], str)):
            return ['investigations only takes an intro update']
        return []
    key = op.get('id')
    if not isinstance(key, str) or not SLUG.fullmatch(key): return ['bad investigation id']
    if action == 'create' and key in entries: return ['duplicate investigation id']
    if action != 'create' and key not in entries: return ['unknown investigation id']
    if action == 'delete':
        if set(op) != {'op', 'kind', 'id'}: return ['unexpected deletion field']
        del entries[key]
        return []
    if (set(op) != {'op', 'kind', 'id', 'set'} or not isinstance(fields, dict)
            or set(fields) - ((INV_FIELDS - {'id'}) | INV_OPTIONAL | {'append'})):
        return ['unexpected investigation field']
    row = dict(entries.get(key, {'id': key, 'state': 'draft', 'body': '', 'order': len(entries) + 1,
                                 'planned': [], 'links': [], 'video': '', 'demo': ''}))
    row = {'body': '', 'links': [], 'video': '', 'demo': '', **row}
    row.update(fields)
    if 'append' in fields:
        extra = row.pop('append')
        if 'body' in fields or not isinstance(extra, str) or not extra.strip(): return ['invalid investigation append']
        if not isinstance(row['body'], str): return ['invalid investigation body']
        row['body'] = (row['body'].rstrip('\n\r') + '\n\n' if row['body'].strip() else '') + extra
    if ('question' not in fields and row.get('question') and isinstance(row['body'], str)
            and (row['body'].strip() or row['links'] or row['demo'] or row['video'])):
        del row['question']
    if row.get('question') is False: del row['question']
    if row.get('previewOnly') is False: del row['previewOnly']
    if row.get('textFormat') == 'entry': del row['textFormat']
    errors = check_entry(row, pieces, public)
    if not errors: entries[key] = row
    return errors


def check_changeset(path, root, titles, warns=None):
    errs = []
    warns = [] if warns is None else warns
    text = pathlib.Path(path).read_text(encoding='utf-8')
    data = root / 'blawg' / 'data'
    if working_copy(text): return ['private investigation material in changeset']
    page = load_json(data / 'investigations.json', errs, {})
    rows = page.get('entries') if isinstance(page, dict) else None
    entries = {row['id']: row for row in rows if isinstance(row, dict) and isinstance(row.get('id'), str)} if isinstance(rows, list) else {}
    pieces = {p['id']: dict(p) for p in (load_json(data / 'pieces.json', errs, []) or []) if isinstance(p, dict) and 'id' in p}
    conns = {c['id']: dict(c) for c in (load_json(data / 'connections.json', errs, []) or []) if isinstance(c, dict) and 'id' in c}
    groups = {g.get('id') for g in (load_json(data / 'groups.json', errs, []) or [])}
    art = load_json(data / 'art.json', errs, None) or {}
    arts = {a.get('id') for a in art.get('library') or []}
    bodies = {pid: (root / 'blawg' / 'pieces' / f'{pid}.md').read_text(encoding='utf-8') for pid, p in pieces.items()
              if p.get('body') and (root / 'blawg' / 'pieces' / f'{pid}.md').is_file()}
    if titles:
        for i in held_hits(text, titles): errs.append(f'held title #{i} appears in this changeset')
    try:
        if str(path).lower().endswith('.md') or text.lstrip().startswith('---'):
            meta, body = parse_front_matter(text)
            pid = meta.get('id')
            kind = meta.get('kind', 'piece')
            entity = pieces
            if 'tags' in meta: meta['tags'] = [t.strip() for t in (meta['tags'] or '').split(',') if t.strip()]
            if kind == 'site':
                if set(meta) != {'kind', 'field'} or meta.get('field') not in SITE_TEXT:
                    raise ValueError('use kind: site and field: intro, tvIntro or browseIntro')
                meta = {meta['field']: body}
            elif kind == 'art':
                if set(meta) != {'kind', 'id'} or not pid:
                    raise ValueError('an artwork caption needs kind: art and the artwork id')
                meta = {'caption': body}
            elif kind == 'investigation':
                meta.pop('kind')
                entity = entries if pid else {}
                pid = pid or slug(meta.get('title'))
                if 'planned' in meta: meta['planned'] = [k.strip() for k in meta['planned'].split(',')]
                if 'order' in meta: meta['order'] = float(meta['order'])
                if meta.get('question') in ('true', 'false'): meta['question'] = meta['question'] == 'true'
                if meta.get('previewonly') in ('true', 'false'): meta['previewOnly'] = meta.pop('previewonly') == 'true'
            else:
                if kind == 'piece': meta.pop('kind', None)
                if 'corepreview' in meta:
                    meta['corePreview'] = meta.pop('corepreview') or ''
                if 'coreorder' in meta:
                    order = meta.pop('coreorder')
                    meta['coreOrder'] = float(order) if order is not None else None
                if not pid:
                    same = [k for k, p in pieces.items() if norm(p.get('title')) == norm(meta.get('title'))]
                    pid = same[0] if same else re.sub(r'[^a-z0-9]+', '-', (meta.get('title') or 'piece').lower()).strip('-')
            sett = {k: meta[k] for k in meta if k != 'id'}
            if kind not in ('site', 'art'): sett['body'] = body
            update = kind in ('site', 'art') or pid in entity
            op = {'op': 'update' if update else 'create', 'kind': kind, 'set': sett}
            if kind != 'site': op['id'] = pid
            cs = {'changeset': 1, 'ops': [op]}
        else:
            cs = json.loads(text)
    except Exception as e:
        return errs + [f'cannot read: {e}']
    if not isinstance(cs, dict): return errs + ['changeset must be a JSON object']
    if cs.get('changeset') != 1: errs.append('"changeset" must be 1')
    if 'author' in cs and cs['author'] not in ('waleed', 'claude', 'warb'): errs.append(f'bad author {cs["author"]!r}')
    for k in cs:
        if k not in ('changeset', 'author', 'note', 'ops', 'files'): errs.append(f'unknown top-level key {k!r}')
    for fp in (cs.get('files') or {}):
        if not (IMG.match(fp) or ART_IMG.match(fp)): errs.append(f'bad filename {fp!r}')
    ops = cs.get('ops')
    if not isinstance(ops, list): return errs + ['"ops" must be a list']
    inside_repo = pathlib.Path(path).resolve().is_relative_to(root.resolve())
    for i, op in enumerate(ops, 1):
        e = []
        if not isinstance(op, dict): errs.append(f'op {i}: not an object'); continue
        kind, oid, sett = op.get('kind'), op.get('id'), op.get('set') or {}
        if op.get('op') == 'assign':
            if kind != 'art': e.append('assign only works on kind "art"')
            if op.get('target') not in ('piece', 'type', 'group', 'gallery'): e.append(f'bad assign target {op.get("target")!r}')
            for a in op.get('art') or []:
                if a not in arts: e.append(f'unknown art id {a!r}')
            if op.get('target') == 'piece' and op.get('key') not in pieces: e.append(f'unknown piece id {op.get("key")!r}')
            if op.get('target') == 'type' and op.get('key') not in TYPES: e.append(f'bad type {op.get("key")!r}')
            if op.get('target') == 'group' and op.get('key') not in groups: e.append(f'unknown group {op.get("key")!r}')
        elif kind == 'investigation' and op.get('op') == 'promote':
            e += promote_entry(op, entries, pieces, groups, bodies)
        elif op.get('op') not in ('create', 'update', 'delete'): e.append(f'bad op {op.get("op")!r}')
        elif kind in ('investigation', 'investigations'):
            e += change_investigation(op, entries, pieces, public=inside_repo)
        elif kind == 'site':
            if op['op'] != 'update': e.append('site only takes update')
            for k in sett:
                if k not in SITE_TEXT and k not in SITE_COLORS and k != 'featured': e.append(f'unknown site field {k!r}')
                if k in SITE_COLORS and sett[k] is not None and not valid_color_pair(sett[k]):
                    e.append(f'{k} must have dark and paper values in #RRGGBB format')
                if k in SITE_TEXT:
                    if not isinstance(sett[k], str): e.append(f'{k} must be Markdown text')
                    elif working_copy(sett[k]): e.append('private editorial material')
            if 'featured' in sett and (not isinstance(sett['featured'], list) or any(i not in pieces for i in sett['featured'])): e.append('featured must be a list of existing piece ids')
        elif kind not in ('piece', 'connection', 'art', 'group'): e.append(f'bad kind {kind!r}')
        elif not isinstance(oid, str) or not (ART_ID if kind == 'art' else SLUG).match(oid): e.append(f'bad id {oid!r}')
        elif kind == 'group':
            if op['op'] == 'create' and oid in groups: e.append(f'group id {oid!r} already exists')
            if op['op'] in ('update', 'delete') and oid not in groups: e.append(f'unknown group {oid!r}')
            for k in sett:
                if k not in ('name', 'order', 'hidden', 'intro'): e.append(f'unknown group field {k!r}')
            if op['op'] == 'delete' and any(p.get('group') == oid for p in pieces.values()): e.append(f'group {oid!r} still has pieces')
            if not e:
                if op['op'] == 'delete': groups.discard(oid)
                else: groups.add(oid)
        elif kind == 'piece':
            if oid == 'investigations': e.append('investigations is a reserved piece id')
            if op['op'] == 'create' and oid in pieces: e.append(f'id {oid!r} already exists')
            if op['op'] in ('update', 'delete') and oid not in pieces: e.append(f'unknown piece id {oid!r}')
            for k in sett:
                if k not in PIECE_FIELDS: e.append(f'unknown piece field {k!r}')
            e += check_metadata(sett, False)
            if op['op'] == 'create' and not str(sett.get('title') or '').strip(): e.append('a new piece needs a title')
            if 'title' in sett:
                dup = [k for k, p in pieces.items() if k != oid and norm(p.get('title')) == norm(sett['title'])]
                if dup: e.append(f'duplicate title: same as piece {dup[0]!r}')
            if sett.get('group') is not None and 'group' in sett and sett['group'] not in groups: e.append(f'bad group {sett["group"]!r}')
            if sett.get('type') is not None and sett['type'] not in TYPES: e.append(f'bad type {sett["type"]!r}')
            if 'state' in sett and sett['state'] not in STATES: e.append(f'bad state {sett["state"]!r}')
            if sett.get('img') is not None and not IMG.match(str(sett['img'])): e.append(f'bad image filename {sett["img"]!r}')
            if not e:
                if op['op'] == 'delete':
                    pieces.pop(oid, None)
                    for cid, c in list(conns.items()):
                        if oid in c.get('ends', []):
                            c['ends'] = [x for x in c['ends'] if x != oid]
                            if len(c['ends']) < 2: conns.pop(cid)
                else:
                    pieces.setdefault(oid, {'id': oid}).update({k: v for k, v in sett.items() if k != 'body'})
                    if 'body' in sett: bodies[oid] = str(sett['body'] or '')
        elif kind == 'connection':
            if op['op'] == 'create' and oid in conns: e.append(f'connection id {oid!r} already exists')
            if op['op'] in ('update', 'delete') and oid not in conns: e.append(f'unknown connection id {oid!r}')
            for k in sett:
                if k not in ('ends', 'text', 'label', 'state', 'quotes'): e.append(f'unknown connection field {k!r}')
            if op['op'] == 'create' and 'ends' not in sett: e.append('a connection needs ends')
            if 'ends' in sett:
                ends = sett['ends'] if isinstance(sett['ends'], list) else []
                if len(ends) < 2: e.append('a connection needs 2 or more ends')
                for x in ends:
                    if x not in pieces: e.append(f'connection to unknown or deleted piece {x!r}')
            if 'state' in sett and sett['state'] not in CONN_STATES: e.append(f'bad connection state {sett["state"]!r}')
            if 'quotes' in sett or 'ends' in sett:
                quotes = sett.get('quotes', conns.get(oid, {}).get('quotes') or {})
                ends_now = sett.get('ends', conns.get(oid, {}).get('ends') or [])
                if not isinstance(quotes, dict): e.append('quotes must be an object {pieceId: "exact passage"}'); quotes = {}
                for pid, q in quotes.items():
                    body = bodies.get(pid, '')
                    if pid not in ends_now: e.append(f'quote for {pid!r}, which is not an end')
                    elif not isinstance(q, str) or not q.strip(): e.append(f'quote for {pid!r} must be non-empty text')
                    elif body.strip():
                        if q not in body: e.append(f'quote for {pid!r} is not found verbatim in its body')
                    else: warns.append(f'op {i}: quote for {pid!r} cannot be checked (no body yet)')
            if not e:
                if op['op'] == 'delete': conns.pop(oid, None)
                else: conns.setdefault(oid, {'id': oid}).update(sett)
        else:
            if op['op'] == 'create' and oid in arts: e.append(f'art id {oid!r} already exists')
            if op['op'] in ('update', 'delete') and oid not in arts: e.append(f'unknown art id {oid!r}')
            for field in sett:
                if field not in ART_FIELDS: e.append(f'unknown art field {field!r}')
            if not isinstance(sett.get('caption', ''), str): e.append('caption must be Markdown text')
            elif working_copy(sett.get('caption', '')): e.append('private editorial material')
            src, k = sett.get('src'), sett.get('kind')
            if src is not None:
                if k == 'ascii' and not ASCII.match(str(src)): e.append(f'bad ascii src {src!r}')
                if k != 'ascii' and not ART_IMG.match(str(src)): e.append(f'bad art filename {src!r}')
            if not e:
                if op['op'] == 'delete': arts.discard(oid)
                else: arts.add(oid)
        errs += [f'op {i}: {x}' for x in e]
    return errs


# ---------------------------------------------------------------- main / selftest
def check_reader(root):
    """A release contains no author-only records, even with empty placeholder values."""
    data, errs = root / 'blawg' / 'data', []
    def rows(name):
        items = load_json(data / (name + '.json'), errs, [])
        return items if isinstance(items, list) else []
    groups, pieces, links = rows('groups'), rows('pieces'), rows('connections')
    visible = {g.get('id') for g in groups if isinstance(g, dict) and not g.get('hidden')}
    public = {p.get('id') for p in pieces if isinstance(p, dict) and p.get('state') == 'live'
              and (p.get('group') is None or p.get('group') in visible)}
    if len(visible) != len(groups): errs.append('groups.json contains hidden or duplicate groups')
    if len(public) != len(pieces): errs.append('pieces.json contains nonpublic or duplicate pieces')
    if any(not isinstance(c, dict) or c.get('state') != 'live' or not isinstance(c.get('ends'), list)
           or not set(c['ends']) <= public for c in links):
        errs.append('connections.json contains nonpublic connections')
    page = load_json(data / 'investigations.json', errs, {})
    allowed = {'id', 'title', 'state', 'section', 'order', 'planned', 'tags'}
    for i, row in enumerate(page.get('entries', []), 1):
        if row.get('question') and set(row) - allowed - {'question'}:
            errs.append(f'investigations.json: title {i} has extra fields')
        if row.get('previewOnly') and set(row) - allowed - {'previewOnly', 'excerpt'}:
            errs.append(f'investigations.json: preview {i} has extra fields')
    return errs


def run(root, changesets, quiet=False, reader_only=False):
    titles, sources = held_titles(root)
    out = (lambda *a: None) if quiet else print
    if sources: out(f'held-title check: {len(titles)} held titles from {", ".join(sources)}')
    else: out('held-title check SKIPPED: no private source (set BLAWG_PRIVATE_DIR or add the content-private/ symlink); other checks still run')
    errs = check_repo(root, titles)
    if reader_only and not errs:
        errs += check_reader(root)
    warns = []
    for cs in changesets:
        w = []
        errs += [f'{cs}: {e}' for e in check_changeset(cs, root, titles, w)]
        warns += [f'{cs}: {x}' for x in w]
    for x in warns: out('WARN ' + x)
    for e in errs: out('FAIL ' + e)
    out('blawg public check: ' + ('OK' if not errs else f'{len(errs)} problem(s)'))
    return errs


def selftest():
    ok = True
    def expect(name, errs, pattern):
        nonlocal ok
        hit = any(re.search(pattern, e) for e in errs)
        print(('ok   ' if hit else 'FAIL ') + name)
        ok = ok and hit
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='blawg-selftest-'))
    try:
        priv = tmp / 'private'; priv.mkdir()
        (priv / 'content.json').write_text(json.dumps({'held_titles': ['Fake held title omega'], 'pieces': [{'title': 'Fake never public sigma', 'never_public': True}]}))
        (priv / 'directory_seed.json').write_text(json.dumps({'held_never_public': [{'title': 'Fake seed held kappa', 'display_title': 'Fake kappa'}]}))
        os.environ['BLAWG_PRIVATE_DIR'] = str(priv)
        os.environ.pop('BLAWG_SEED', None)
        def fresh():
            r = tmp / 'repo'
            if r.exists(): shutil.rmtree(r)
            (r / 'blawg' / 'data').mkdir(parents=True); (r / 'blawg' / 'pieces').mkdir(); (r / 'assets' / 'ascii').mkdir(parents=True)
            (r / 'assets' / 'ascii' / 'fake-tree.js').write_text('//fake\n')
            (r / 'blawg' / 'data' / 'groups.json').write_text(json.dumps([{'id': 'alpha', 'name': 'Fake group', 'order': 1, 'accent': 'orange', 'art': None}]))
            (r / 'blawg' / 'data' / 'pieces.json').write_text(json.dumps([
                {'id': 'fake-live', 'title': 'Fake live piece', 'desc': 'fake', 'group': 'alpha', 'type': 'Note', 'state': 'live', 'art': [], 'img': None, 'locked': False, 'body': True},
                {'id': 'fake-seed', 'title': 'Fake seed piece', 'desc': 'fake', 'group': 'alpha', 'type': None, 'state': 'seed', 'art': [], 'img': None, 'locked': False, 'body': False}]))
            (r / 'blawg' / 'data' / 'connections.json').write_text(json.dumps([{'id': 'lk-001', 'ends': ['fake-live', 'fake-seed'], 'text': '', 'label': '', 'state': 'live'}]))
            (r / 'blawg' / 'data' / 'art.json').write_text(json.dumps({'library': [{'id': 'fake-tree', 'name': 'Fake tree', 'kind': 'ascii', 'src': 'assets/ascii/fake-tree.js'}], 'assign': {'piece': {}, 'type': {}, 'group': {}}, 'gallery': []}))
            (r / 'blawg' / 'pieces' / 'fake-live.md').write_text('Fake body.\n')
            return r
        r = fresh()
        base = run(r, [], quiet=True)
        print(('ok   ' if not base else 'FAIL ') + 'clean fake repo passes' + ('' if not base else f' ({base})'))
        ok = ok and not base
        inv = r / 'blawg' / 'data' / 'investigations.json'
        entry = {'id': 'fake-entry', 'title': 'Test', 'section': INV_SECTIONS[0], 'order': 1, 'state': 'live',
                 'body': '[Example](piece:fake-live)', 'planned': ['video'], 'links': [], 'video': '', 'demo': ''}
        def write_page(*rows):
            inv.write_text(json.dumps({'intro': '', 'entries': rows}))
        write_page({**entry, 'body': '', 'question': True, 'planned': ['short'], 'tags': ['Architecture']})
        public_pieces = r / 'blawg' / 'data' / 'pieces.json'
        records = json.loads(public_pieces.read_text())
        records[0].update(group=None, coreOrder=1, tags=['Architecture'])
        public_pieces.write_text(json.dumps(records))
        question_note = tmp / 'question.md'
        question_note.write_text('---\nkind: investigation\ntitle: A question?\nquestion: true\nstate: live\nsection: Case Studies\nplanned: short\ntags: Music, Film\n---\n')
        piece_note = tmp / 'piece.md'
        piece_note.write_text('---\nkind: piece\ntitle: Fieldwork\nstate: live\ncoreOrder: 2\ntags: History, Music\n---\nExample.\n')
        valid = run(r, [question_note, piece_note], True)
        print(('ok   ' if not valid else 'FAIL ') + 'open questions, ungrouped pieces, tags, shorts and order'); ok = ok and not valid
        for edit, pattern in [({'coreOrder': 0}, 'invalid core order'), ({'tags': ['A', 'a']}, 'normalized'),
                              ({'tags': ['blawg.editorial/1']}, 'private tag'), ({'sourceIds': ['x']}, 'unexpected field')]:
            public_pieces.write_text(json.dumps([{**records[0], **edit}, records[1]]))
            expect('pieces: ' + pattern, run(r, [], True), pattern)
        public_pieces.write_text(json.dumps(records))
        write_page(entry)
        patch = tmp / 'entry.json'
        patch.write_text(json.dumps({'changeset': 1, 'ops': [
            {'op': 'update', 'kind': 'investigation', 'id': 'fake-entry', 'set': {'append': 'More', 'section': INV_SECTIONS[3]}},
            {'op': 'update', 'kind': 'investigations', 'set': {'intro': 'Hello'}},
            {'op': 'create', 'kind': 'investigation', 'id': 'new', 'set': {'title': 'New', 'section': INV_SECTIONS[1]}},
            {'op': 'delete', 'kind': 'investigation', 'id': 'new'}]}))
        valid = run(r, [patch], True)
        print(('ok   ' if not valid else 'FAIL ') + 'public investigations and local changeset pass'); ok = ok and not valid
        note = tmp / 'entry.md'
        note.write_text('---\nkind: investigation\ntitle: Notes\nsection: Ideas & Arguments\nplanned: video, post\n---\nSample.\n')
        promotion = tmp / 'promote.json'
        promotion.write_text(json.dumps({'changeset': 1, 'ops': [
            {'op': 'promote', 'kind': 'investigation', 'id': 'fake-entry', 'set': {'pieceId': 'fake-seed'}}]}))
        valid = run(r, [note, promotion], True)
        print(('ok   ' if not valid else 'FAIL ') + 'investigation Markdown and promotion pass'); ok = ok and not valid
        promotion.write_text(promotion.read_text().replace('fake-seed', 'fake-live'))
        expect('promotion to existing live piece', check_changeset(promotion, r, []), 'overwrite')
        public_patch = r / 'blawg' / 'entry.json'
        public_patch.write_text(patch.read_text())
        expect('draft changeset inside repo', check_changeset(public_patch, r, []), 'private investigation state')
        public_patch.unlink()
        patch.write_text(json.dumps({'changeset': 1, 'ops': [
            {'op': 'update', 'kind': 'investigation', 'id': 'fake-entry', 'set': {'note': 'private'}}]}))
        expect('changeset carries editorial notes', check_changeset(patch, r, []), 'unexpected investigation field')
        for edit, pattern in [({'state': 'draft'}, 'private investigation state'), ({'origin': 'test'}, 'unexpected or missing'),
                              ({'question': 'true'}, 'question flag'), ({'question': True}, 'title-only'),
                              ({'tags': ['blawg.editorial/1']}, 'private tag'), ({'tags': [{'id': 1}]}, 'invalid tag'),
                              ({'tags': [' Film ']}, 'normalized'), ({'sourceIds': ['x']}, 'unexpected or missing'),
                              ({'body': ''}, 'empty live'), ({'body': '[Link](piece:fake-seed)'}, 'unavailable inline'),
                              ({'video': 'https://www.youtube.com/watch?v=ZZZZZZZZZZZ&v=aaaaaaaaaaa'}, 'invalid investigation media'),
                              ({'links': [{'kind': 'essay', 'id': 'fake-seed', 'label': 'Link'}]}, 'unavailable or duplicate')]:
            write_page({**entry, **edit})
            expect('investigations: ' + pattern, run(r, [], True), pattern)
        write_page(entry, entry)
        expect('duplicate investigation', run(r, [], True), 'duplicate investigation')
        inv.unlink()
        (r / 'scratch.html').write_text('<script id="seed">{"inventory":[{}]}</script>')
        expect('misplaced working document outside blawg', run(r, [], True), 'private investigation material')
        r = fresh(); p = r / 'blawg' / 'data' / 'pieces.json'
        d = json.loads(p.read_text()); d[1]['desc'] = 'mentions the FAKE held-title Omega here'; p.write_text(json.dumps(d))
        expect('planted held title (content.json held_titles) in pieces.json', run(r, [], True), r'held title #1 appears in blawg/data/pieces.json')
        r = fresh(); (r / 'blawg' / 'notes.md').write_text('x fake never public sigma x')
        expect('planted never_public title in another file', run(r, [], True), r'held title #\d appears in blawg/notes\.md')
        r = fresh(); (r / 'blawg' / 'index.html').write_text('<p>Fake seed held kappa</p>')
        expect('planted seed held_never_public title', run(r, [], True), r'held title #\d appears in blawg/index\.html')
        r = fresh(); d = json.loads(p.read_text()); d[1]['state'] = 'draft'; d[1]['body'] = True; p.write_text(json.dumps(d)); (r / 'blawg' / 'pieces' / 'fake-seed.md').write_text('hidden fake body\n')
        e5 = run(r, [], True)
        print(('ok   ' if not e5 else 'FAIL ') + 'hidden piece with a body file passes' + ('' if not e5 else f' ({e5})')); ok = ok and not e5
        r = fresh(); d = json.loads(p.read_text()); d[1]['state'] = 'gone'; p.write_text(json.dumps(d))
        expect('bad piece state', run(r, [], True), r'bad state .gone. for fake-seed')
        r = fresh(); c = r / 'blawg' / 'data' / 'connections.json'; d = json.loads(c.read_text()); d[0]['state'] = 'draft'; c.write_text(json.dumps(d))
        e6 = run(r, [], True)
        print(('ok   ' if not e6 else 'FAIL ') + 'draft connection passes' + ('' if not e6 else f' ({e6})')); ok = ok and not e6
        r = fresh(); (r / 'blawg' / 'pieces' / 'fake-seed.md').write_text('orphan fake body')
        expect('body file without body:true', run(r, [], True), r'blawg/pieces/fake-seed\.md has no piece with body:true')
        r = fresh(); (r / 'blawg' / 'data' / 'site.json').write_text(json.dumps({'intro': 5}))
        expect('site.json bad shape', run(r, [], True), r'site\.json must be')
        for bad in [None, {'dark': '#abcdef', 'paper': 'red'}, {'dark': '#abcdef', 'paper': '#000000', 'notes': 'private'}]:
            r = fresh(); (r / 'blawg' / 'data' / 'site.json').write_text(json.dumps({'tagColors': bad}))
            expect('invalid site color pair', run(r, [], True), r'reader colors')
        r = fresh(); g = r / 'blawg' / 'data' / 'groups.json'; d = json.loads(g.read_text()); d[0]['hidden'] = 'yes'; g.write_text(json.dumps(d))
        expect('hidden is not true', run(r, [], True), r'hidden must be true or absent')
        r = fresh(); (r / 'blawg' / 'img').mkdir(); (r / 'blawg' / 'img' / 'Fake Photo.JPG').write_bytes(b'\xff\xd8')
        expect('filename not plain', run(r, [], True), r'filename is not plain')
        r = fresh(); (r / 'blawg' / 'art').mkdir(); (r / 'blawg' / 'art' / 'fake.webp').write_bytes(b'RIFF')
        expect('.webp exists', run(r, [], True), r'\.webp file')
        r = fresh(); cs = tmp / 'cs.json'
        cs.write_text(json.dumps({'changeset': 1, 'author': 'warb', 'ops': [
            {'op': 'update', 'kind': 'piece', 'id': 'nope', 'set': {'desc': 'x'}},
            {'op': 'create', 'kind': 'piece', 'id': 'fake-dup', 'set': {'title': 'Fake live piece', 'group': 'alpha', 'state': 'live'}},
            {'op': 'create', 'kind': 'piece', 'id': 'fake-enum', 'set': {'title': 'Fake enum', 'group': 'zzz', 'type': 'Invalid format', 'state': 'gone'}},
            {'op': 'delete', 'kind': 'piece', 'id': 'fake-seed'},
            {'op': 'create', 'kind': 'connection', 'id': 'lk-002', 'set': {'ends': ['fake-live', 'fake-seed'], 'state': 'live'}},
            {'op': 'update', 'kind': 'piece', 'id': 'fake-live', 'set': {'img': 'blawg/img/Bad.webp'}}]}))
        errs = check_changeset(cs, r, held_titles(r)[0])
        for name, pat in [('changeset: unknown id', r'unknown piece id .nope.'), ('changeset: duplicate title', r'duplicate title'), ('changeset: bad group', r'bad group'),
                          ('changeset: bad type', r'bad type'), ('changeset: bad state', r'bad state'), ('changeset: connection to deleted piece', r"deleted piece 'fake-seed'"),
                          ('changeset: bad filename', r'bad image filename')]:
            expect(name, errs, pat)
        r = fresh(); c = r / 'blawg' / 'data' / 'connections.json'; d = json.loads(c.read_text()); d[0]['quotes'] = {'fake-live': 'Fake body.'}; c.write_text(json.dumps(d))
        e3 = run(r, [], True)
        print(('ok   ' if not e3 else 'FAIL ') + 'live connection quoting its live body passes' + ('' if not e3 else f' ({e3})')); ok = ok and not e3
        d[0]['quotes'] = {'fake-live': 'Not in the body.'}; c.write_text(json.dumps(d))
        expect('quote not found verbatim in live body', run(r, [], True), r'not found verbatim')
        d[0]['quotes'] = {'fake-seed': 'unpublished words'}; c.write_text(json.dumps(d))
        expect('live connection quoting a piece with no public body', run(r, [], True), r'has no body file')
        qcs = tmp / 'quotes.json'
        qcs.write_text(json.dumps({'changeset': 1, 'ops': [{'op': 'update', 'kind': 'connection', 'id': 'lk-001', 'set': {'quotes': {'fake-live': 'nope, not there'}}}]}))
        expect('changeset: quote not in live body', check_changeset(qcs, r, []), r'not found verbatim')
        qcs.write_text(json.dumps({'changeset': 1, 'ops': [{'op': 'update', 'kind': 'connection', 'id': 'lk-001', 'set': {'quotes': {'fake-live': 'Fake body', 'fake-seed': 'anything'}}}]}))
        w = []; e4 = check_changeset(qcs, r, [], w)
        print(('ok   ' if not e4 and any('cannot be checked' in x for x in w) else 'FAIL ') + 'changeset: valid quote passes, seed quote only warns'); ok = ok and not e4 and bool(w)
        good = tmp / 'good.md'
        good.write_text('---\ntitle: Fake new live piece\ngroup: alpha\ntype: Note\nstate: live\n---\nFake body.\n')
        e2 = check_changeset(good, r, held_titles(r)[0])
        print(('ok   ' if not e2 else 'FAIL ') + 'valid .md changeset passes' + ('' if not e2 else f' ({e2})')); ok = ok and not e2
        gcs = tmp / 'groups.json'
        gcs.write_text(json.dumps({'changeset': 1, 'ops': [
            {'op': 'update', 'kind': 'group', 'id': 'alpha', 'set': {'name': 'Fake renamed', 'hidden': True}},
            {'op': 'create', 'kind': 'group', 'id': 'fake-new', 'set': {'name': 'Fake new'}},
            {'op': 'update', 'kind': 'site', 'set': {'intro': 'Fake intro.', 'tagColors': {'dark':'#123456', 'paper':'#BBDDF8'}, 'formatColors':None}}]}))
        e7 = check_changeset(gcs, r, [])
        print(('ok   ' if not e7 else 'FAIL ') + 'changeset: group and site ops pass' + ('' if not e7 else f' ({e7})')); ok = ok and not e7
        gcs.write_text(json.dumps({'changeset': 1, 'ops': [{'op': 'update', 'kind': 'group', 'id': 'nope', 'set': {'colour': 'x'}}, {'op': 'update', 'kind': 'site', 'set': {'title': 'x'}}]}))
        e8 = check_changeset(gcs, r, [])
        for name, pat in [('changeset: unknown group', r'unknown group .nope.'), ('changeset: unknown group field', r'unknown group field'), ('changeset: unknown site field', r'unknown site field')]:
            expect(name, e8, pat)
        leak = tmp / 'leak.md'
        leak.write_text('---\ntitle: Fake held title omega\ngroup: alpha\nstate: live\n---\nx\n')
        expect('changeset carrying a held title', check_changeset(leak, r, held_titles(r)[0]), r'held title #1 appears in this changeset')
        os.environ.pop('BLAWG_PRIVATE_DIR')
        os.environ['BLAWG_PRIVATE_DIR'] = str(tmp / 'missing')
        r = fresh(); t, s = held_titles(r)
        print(('ok   ' if not s and not run(r, [], True) else 'FAIL ') + 'no private source: skipped, other checks still run'); ok = ok and not s
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        os.environ.pop('BLAWG_PRIVATE_DIR', None)
    print('selftest: ' + ('OK' if ok else 'FAILED'))
    return ok


def main(argv):
    root, args, reader_only = ROOT, [], False
    it = iter(argv)
    for a in it:
        if a == '--selftest': return 0 if selftest() else 1
        if a == '--reader-only': reader_only = True
        elif a == '--root': root = pathlib.Path(next(it)).resolve()
        elif a in ('-h', '--help'): print(__doc__); return 0
        else: args.append(a)
    return 1 if run(root, args, reader_only=reader_only) else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
