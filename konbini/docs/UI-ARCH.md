# Turno Noche — arquitectura de la UI

Plain ES modules, no build. `index.html` → `js/main.js` (loads content, storage, voices, builds the
app, routes). The engine (`js/core`) is pure; the UI only calls its API (docs/API.md) and saves.

```
js/main.js          boot: content fetch (≤4 in flight + retries), storage, voices, day start, selftest
js/ui/app.js        registerScreen / addGuard / createApp (app context, hash router, toast, sheet, navbar)
js/ui/routes.js     the screen registry — one line per screen
js/ui/dom.js        DOM helpers, furigana, sentences + gloss popover, characters, storefront
js/ui/home.js       el local (#/)            js/ui/session.js  turn runner (#/turno)
js/ui/results.js    ticket del turno (#/ticket)  js/ui/welcome.js  first visit (#/bienvenida)
js/ui/placeholder.js  "próximamente" screens  js/ui/selftest.js  ?selftest=N scripted player
js/ex/*.js          one module per exercise kind (SPEC §7) + common.js flows, index.js registry
css/screens.css     screen and exercise styles (base.css / components.css are the kit)
```

## Adding a screen

1. Create `js/ui/<name>.js`:

```js
import { h } from './dom.js';
export default {
  id: 'cuaderno', path: '/cuaderno',                    // route = '#/cuaderno'
  nav: { label: 'Cuaderno', icon: '📓', order: 20 },    // optional: shows in the bottom nav
  mount(view, app, params) {                             // view = empty <main>; params = query of the hash
    view.append(h('h1', 'Cuaderno'));
    return () => {};                                     // optional cleanup on leave
  },
};
```

2. One line in `js/ui/routes.js`: `registerScreen(cuaderno);` Done. Guards (`addGuard(fn)`) get
`(match, app)` and may return another hash route (used by the first-visit redirect).

## App context (`app`)

| member | what |
|---|---|
| `state` | current save (getter; never mutate — engine functions return new states) |
| `content` | built content (`Content` in API.md) |
| `caps` | `{ voice, keyboard }` passed to the engine |
| `commit(next)` | set the new state and save it (toast if storage fails) |
| `go('#/route')`, `route()`, `render()` | navigation |
| `toast(text, { icon, celebrate, soft, ms })` | short message |
| `sheet({ title, body, actions:[{id,label,kind,onClick,close}], onClose })` | bottom sheet → `{ close, el }` |
| `audio` | the core audio module (`speak`, `sfx`, …) |
| `now()` | clock (fixed in selftest) |
| `memo` | in-memory scratch between screens (e.g. `memo.ticket` for the receipt) |
| `pace` | animation multiplier (0.05 in selftest) |
| `hooks` | optional test hooks: `onTask, onSubmit, onFeedback, onError, onTurnEnd, onTicketDone` |
| `setHour(h)` | sky tint |

## DOM helpers (`js/ui/dom.js`)

- `h('tag.cls#id', { class, dataset, on:{click}, lang, ... }, ...children)` — element builder (no innerHTML anywhere). `clear`, `$`, `$$`, `wait`, `fmt` (1.234), `stripWave` (drops the 〜 decoration).
- `rubyParts(surface, reading)` / `rubyNodes` / `jpWord` — furigana only over kanji runs; shared kana stripped at both ends (katakana compared as hiragana); inner kana split when unambiguous. `rubySelfCheck()` runs the inline cases (reported by the selftest).
- `renderSentence(sentence, { tappable, gaps, blank, kanaNight })` — tokens `{t,r?,v}`, `{t,p}`, `{t,x}`, `{t,g}`; `v`/`g`/`p` tokens are buttons opening a gloss popover inside the closest `.bubble` or `[data-gloss-host]`. Gaps between tokens on kana-heavy sentences.
- `sayLine(who, body, opts)`, `avatar`, `charName` — a character speaking. `storefront(...)`, `setClock`, `setSeg`, `confetti`.

## Exercise modules (`js/ex/<kind>.js`)

`export default { id, canRun(task, caps), render(el, task, api) }` where `render` returns a
Promise of the outcome `{ correct, ms, hintUsed, firstTry, nearMiss?, missed?, given?, note? }`.
Register in `js/ex/index.js`. The runner (`createCounter` in session.js) gives `api`:
`elapsed()`, `speak(text)`, `sfx(name)`, `keys(fn)` (key handler for digits), `bar({ label, submit, hint, hintLabel, enabled })`
(the bottom action bar), `who`, `task`, `app`, `pace`, `caps`. Shared flows in `common.js`:
`choiceFlow` (tap to select, tap again / Enter to confirm, digits), `kanaInput` + `typedFlow`
(live romaji→kana, one free retry on a near miss or a synonym via `checkSynonym`), `cueOf(prompt)`
(shows `prompt.cue` for Spanish prompts). The runner submits right after the answer, before the
feedback panel, so a reload never loses a score; `pairs` returns `missed` (item ids) for the
shared boards (`batch`, `review-pairs`).

## Conventions

- World words only: turno, cliente, productos al 半額, yenes, post-it, ticket, franco, encargos, libreta, 店長. No "lección", "repaso", "XP".
- Feedback always shows the right answer and a one-line reason; mistakes are warm ("vuelve en un rato").
- Thumb first: primary action in the bottom bar, 360 px wide must work; keyboard: digits choose, Enter confirms/continues, Escape pauses.
- Units marked `_stub` are skipped by the engine; the UI never assumes a unit is complete.
- Screen styles go in `css/screens.css`; use kit tokens/classes from docs/UI-KIT.md.

## Self-test

`index.html?selftest=3` plays 3 turns with a scripted player on a throwaway storage key
(`selftest.` prefix) and writes a JSON report into `<pre id="selftest">` (title becomes
`SELFTEST DONE`). Options: `&unit=u25` (place the player at that unit, cards matured),
`&ep=1` (aim at the episode), `&due=N`, `&voice=1`, `&days=N`, `&gallery=0`, `&show=<kind>`
(stop on that kind for screenshots), `&answer=1`, `&stay=1`. Kinds the turns did not reach are
built with `buildExerciseTask` and played in a "galería" pass. Report: `byKind` (rendered /
completed / correct / wrong / source), `phases`, `boards`, `nearMiss`, `synonymTried`,
`resumeTested`, `pauseTested`, `ruby`, `errors`, `turnSummaries`.
