# Blawg data contract (shared by the reader and the editor)

All paths are inside the repo. Everything is plain JSON or Markdown under `blawg/`.
The repo is public: anything saved here can be read on GitHub, whether the site shows it or not.

## What the site shows
A piece is shown when its `state` is `live` and its group does not have `hidden: true`.
Everything else stays in the files and is not listed.

## blawg/data/groups.json
`[{"id":"make","name":"What I make and how","order":1,"accent":"orange"|"teal","art":null|"<artId>","hidden":true}]`
`hidden` is present only when the group is hidden. `order` runs 1..N. accent is orange for odd order, teal for even. ids never change.

## blawg/data/pieces.json (every piece)
`[{"id":"make-philosophy-of-building-apps","title":"...","desc":"...","group":"make"|null,"type":"Principle"|"Question"|"Stance"|"Case study"|"Reaction"|"Log"|"Note"|"Door"|null,"state":"live"|"draft"|"seed","art":["<artId>",...],"img":null|"blawg/img/<file>.jpg","locked":false,"body":false|true}]`
- `state:"live"` = shown. `draft` and `seed` = hidden. The editor writes `draft`; `seed` is the older word for a title with no text.
- `body:true` means `blawg/pieces/<id>.md` exists.
- Locked essays: `"locked":true` and `"cipher":"<base64>"` instead of a .md file.
- ids: lowercase slug `[a-z0-9-]+`, stable, never reused.

## blawg/pieces/<id>.md
Plain Markdown body only (no front matter). Written for every piece that has text, shown or hidden.
A link to another piece is `[words](piece:<pieceId>)`. When that piece is shown the link opens it. When it exists and is not shown, the words still print as a link, and a tap opens a small card (its title and line when its section is shown). An id no piece has prints plain words.
`==words==` is a highlight.
A picture inside a text is `![words](img/<plain-name>.jpg|png)`: the file is `blawg/img/<plain-name>`. The editors' "insert image" button makes both. Works in bodies, the blog intro and section intros.

## blawg/data/connections.json
`[{"id":"lk-001","ends":["<pieceId>","<pieceId>",...],"text":"his words or empty string","label":"","state":"live"|"draft","quotes":{"<pieceId>":"exact passage"}}]`
2+ ends. The reader draws a connection when its state is `live` and at least two of its ends are shown.
`quotes` is optional; each passage must appear verbatim in that piece's .md.
The editor adds a connection when a body links to another piece.

## blawg/data/site.json
`{"intro":"<Markdown>"}`: the paragraph under the title. An empty string means no intro.

## blawg/data/featured.json
`{"pieces":["<pieceId>",...]}`: the pieces the portfolio's Writing section (Essays) lists, in this order. The portfolio (`index.html`, `loadFeaturedPieces`) reads it on load and links each one to `blawg/#p=<pieceId>`.
Only shown pieces appear; an id whose piece is hidden is skipped until it is shown. To change what the portfolio features, edit this list: the editor's ☆ beside a piece, the "featured on the portfolio" list on its site tab, or by hand. In a changeset it is the site field `featured` (the whole list).

## blawg/data/sections.json
`{"intros":{"<groupId>":"<Markdown>"}}`: each section's own intro, shown on the home page when its button is picked. A section with no entry has no intro.
Edited on the editor page (site tab, the box under each category) and in the reader's edit mode (`#edit`). In a changeset it is the group field `intro`.

## blawg/data/art.json
`{"library":[{"id":"fallen-tree","name":"Fallen tree","kind":"ascii"|"img","src":"assets/ascii/fallen-tree.js"|"blawg/art/<file>.png"}],
  "assign":{"piece":{"<pieceId>":["<artId>"]},"type":{"Case study":"<artId>"},"group":{"<groupId>":"<artId>"}},
  "gallery":["<artId>",...]}`
TV order: piece art > type default > group art > gallery.

## blawg/img/ and blawg/art/
JPG or PNG only, plain lowercase filenames `[a-z0-9-]+\.(jpg|png)`, resized to <=1600px wide and <=400KB before commit. No WebP.

## Changeset (import format; same for the editor's Import, a Claude chat, and Warb PRs)
```json
{"changeset":1,"author":"waleed|claude|warb","note":"optional","ops":[
  {"op":"create","kind":"piece","id":"new-id","set":{"title":"...","desc":"...","group":"make","type":"Note","state":"draft","body":"markdown..."}},
  {"op":"update","kind":"piece","id":"existing-id","set":{"desc":"..."}},
  {"op":"delete","kind":"piece","id":"existing-id"},
  {"op":"create","kind":"connection","id":"lk-002","set":{"ends":["a","b"],"text":"...","label":"","state":"draft"}},
  {"op":"update","kind":"connection","id":"lk-002","set":{"state":"live"}},
  {"op":"delete","kind":"connection","id":"lk-002"},
  {"op":"create","kind":"group","id":"new-group","set":{"name":"...","order":13,"hidden":false}},
  {"op":"update","kind":"group","id":"make","set":{"name":"...","hidden":true}},
  {"op":"delete","kind":"group","id":"empty-group"},
  {"op":"update","kind":"site","set":{"featured":["piece-id","another-piece-id"]}},
  {"op":"update","kind":"site","set":{"intro":"..."}},
  {"op":"assign","kind":"art","target":"piece|type|group|gallery","key":"<pieceId|type|groupId>","art":["<artId>"]}
]}
```
A `.md` file with a front-matter header (`title, group, type, state`, optional `id`, `desc`) is one piece create/update.
Validation: unknown ids, connection to a deleted/unknown piece, duplicate titles, bad group/type/state, bad filenames → flagged with a reason; nothing applies until the diff is accepted.
Deleting a piece also deletes connections that would drop below 2 ends (listed in the diff).
A group can be deleted only when no piece is in it.

## Privacy (hard rule — repo is public)
- Held titles and private pieces never enter the repo in any form (data, comments, tests, commit messages, hashes).
- Nothing in this repo is private. Unfinished text saved by the editor is hidden from the site and readable on GitHub.
- `tools/blawg/check_public.py` fails the commit/CI if: a held title (read from the gitignored `content-private/` dir when present) appears anywhere under blawg/, a .md under `blawg/pieces/` has no piece with `body:true`, a filename is not plain, a .webp exists, or a data file is malformed.

## TV art (blawg/media)

The blog does not draw the ASCII pieces live. Each piece is a short silent video with a still first frame:
`blawg/media/<piece>/loop.mp4` (H.264, 1200 px wide, 24 frames a second), `blawg/media/<piece>/poster.jpg`, and
`blawg/media/index.json` (`{ "<catalog key>": { title, dir, w, h, seconds, loop } }`, in gallery order).
`node tools/blawg/render_media.js [keys…]` makes them from `assets/ascii/` (it needs Playwright and ffmpeg);
`--index` only rewrites the index. The live renderer is still used by the old board and the lab pages.

## Plain pages (blawg/read, and the plain part of blawg/index.html)

The blog's words are also kept as ordinary HTML, so they show with no script and on browsers that cannot run the full page:
the part of `blawg/index.html` between `<!--plain:start-->` and `<!--plain:end-->` (intro, sections, a link to every shown piece)
and one page per shown piece at `blawg/read/<id>.html`. Only live pieces in sections that are not hidden go in.
Every save from edit.html or reader edit mode rewrites them in the same commit (`blawg/editor/static.js`).
After changing data files by hand, run `node tools/blawg/build_static.mjs` (`--check` reports without writing).
The reader's own scripts (`app/md.js`, `app/load.js`, `app/map.js`, the script in index.html) must stay ES5; `tests/node` checks it.

## Operator (editor page, operator tab)
Waleed types a change; a model carries it out and he reviews the result before saving. Code: `blawg/editor/operator.js`.
- The model can only act through four tools (read, search, edit_text, change). Every edit goes through `applyOps`, the same rules as the editor, so it cannot write a file or break the data.
- Its brief (`BRIEF` in operator.js) says what it is for: his hands, not his editor. It never writes prose; it moves, cuts, pastes what he dictates, relinks, places pictures, and changes fields.
- Review shows each changed text word by word. An added word is marked red when no run of three words around it appears in his command or anywhere on the site before the change (`review`).
- "apply and save" is one commit through the editor's normal save. "undo that save" adds a commit that restores the files from before it, and refuses when anything was saved after.
- It runs on Anthropic or OpenAI, whichever the model picked in settings belongs to (a model id can also be typed by hand). The API keys are stored in the browser only, encrypted with the editor password (`blawg.editor.operator`), and each is sent only to its own provider. OpenAI is called through the Responses API with `store: false`, the way Warb calls it.
- Tests: `tests/node/operator.test.mjs`, and the "operator" tests in `tests/editor/editor.test.js` (a scripted fake model; no real API calls).
