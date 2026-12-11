# UI-KIT — Turno Noche (ヨルマート)

Archivos: `css/base.css` (tokens, reset, marco, utilidades) + `css/components.css`. Demo viva: `styleguide.html`.
Orden de `<link>`: base, components, screens. Japonés siempre con `lang="ja"` (o clase `.jp`). Sin JS ni recursos externos.

## Reglas generales
- Estados comunes (clase, sin prefijo): `.is-selected .is-correct .is-wrong .is-dimmed .is-matched`. Wrong = ámbar, nunca rojo.
- Botones reales (`<button>`); objetivos >= 44 px; foco visible global (`:focus-visible`). Sobre fondo oscuro agregar `.on-dark`.
- Furigana: `<ruby>漢<rt>かん</rt></ruby>`. `.furi-off` oculta las `rt` sin mover el layout; `.is-peek` las muestra.
- `prefers-reduced-motion`: todo queda quieto; confeti y destellos desaparecen; el sello queda en su estado final.
- Pegado abajo: `.action-bar`, `.feedback`, `.navbar` (`position: sticky; bottom: 0`, `margin-top:auto`) como ÚLTIMO hijo de `.app`.

## Tokens (`:root`, base.css)
- Noche: `--night-950/900/800/700/600`. Interior: `--fluo-50..400`. Texto: `--ink --ink-soft --ink-mute --moon-text --moon-soft`.
- Marca: `--moon` (amarillo) `--mint` `--indigo` (+`-700 -900 -100`), neón `--neon-moon --neon-mint`.
- Feedback: `--ok/--ok-bg/--ok-ink`, `--almost/-bg/-ink`, `--amber/-bg/-ink`.
- Objetos: `--counter-1/2 --paper --thermal --kraft --postit --lcd-bg --lcd-fg --lcd-dim`.
- Estación: `--season-accent` (sobre claro) `--season-glow` (sobre oscuro) `--season-soft`.
- Cielo: `--sky-top --sky-mid --sky-bot --sky-glow --bldg --star --win`.
- Tipografía: `--font-ui --font-jp --font-mono --font-hand`; `--fs-xs/sm/md/lg/xl/2xl/3xl/4xl/glyph` (12/14/16/18/22/28/36/52/88 px); `--lh-*`.
- Espacio (4 px): `--sp-1..8`. Radios: `--r-sm/md/lg/xl/pill`. Sombras: `--sh-1/2/3/up/inset`, `--glow-moon/mint`.
- Movimiento: `--dur-fast/dur/dur-slow/dur-sky`, `--ease --ease-out --ease-spring`. Otros: `--tap --col --z-sticky/sheet/toast`.

## Marco
```html
<div class="stage" data-hour="23" data-season="haru">   <!-- hour: 23 0 1 2 3 4 5 · season: haru tsuyu natsu aki fuyu -->
  <div class="app">
    <header class="storefront">
      <div class="storefront__top">
        <div class="sign"><span class="sign__moon moon-mark"></span><span class="sign__name" lang="ja">ヨルマート</span><span class="sign__sub">24H</span></div>
        <div class="clock" role="timer"><span class="clock__label">Turno noche</span><span class="clock__time">23<span class="clock__colon">:</span>40</span></div>
      </div>
      <div class="storefront__foot">
        <div class="segbar" role="progressbar" aria-valuenow="6" aria-valuemax="14"><i class="is-done"></i><i class="is-now"></i><i></i>…</div>
        <div class="shiftline"><span>22:00</span><span>05:00</span></div>
      </div>
      <div class="awning"></div>
    </header>
    <main class="screen"> … </main>
    <nav class="navbar">…</nav>   <!-- o .action-bar / .feedback -->
  </div>
</div>
```
`data-hour`/`data-season` pueden cambiarse en vivo (el cielo se desliza). `.segbar > i` : `.is-done`, `.is-now`; `.segbar--slim`.

## Estado
`.status-row > .chip.chip--streak|--yen|--franco > (.chip__icon + texto + .chip__label)`; `.chip--streak.is-idle`, `.chip.is-empty`; `button.chip` = tocable.
`.goal > .goal__label + .goal__pips>i(.is-done) + .goal__val`; `.goal.is-done`.

## Botones
`<button class="btn btn--primary">` · `--secondary` `--ghost` `--moon`(oscuro) · `--icon` (redondo) · `--sm` `--lg` `--block` · `:disabled`/`.is-disabled`.
`<div class="action-bar"><button class="btn btn--icon btn--secondary">💡</button><button class="btn btn--primary">Comprobar</button></div>`

## Personaje
```html
<div class="say"><span class="avatar" style="--c:#e9b44c">👔</span>
  <div class="say__body"><span class="say__name" lang="ja">田中さん <span class="say__role">habitual</span></span>
    <div class="bubble"><p class="jp"><button class="w"><ruby>水<rt>みず</rt></ruby></button>をください。</p>
      <span class="bubble__es">Agua, por favor.</span>
      <span class="gloss"><span class="gloss__jp" lang="ja">水</span><span class="gloss__rd" lang="ja">みず</span><span class="gloss__es">agua</span></span>
    </div></div></div>
```
Variantes: `.say--you` + `.bubble--you` (respuesta del jugador) · `.bubble--narr` · `.bubble__typing>i×3` · `.avatar--sm|--lg|--ring`.
`.w` palabra tocable (`.is-open` mientras muestra glosa, `.w--new`, `.w--plain`). `.gloss` se ancla debajo de `.bubble` (que es `position:relative`); reservar espacio debajo. Ocultar con `hidden`.
Furigana oculta por palabra: `<button class="w furi-off">…</button>` (al espiar: `.is-peek`); por frase: `<p class="jp furi-off">`.

## Mostrador: `.counter` contiene el objeto
- **a. Producto/respuesta**: `.choices > button.choice` (`.choice__emoji .choice__jp .choice__es .choice__sub`); `.choices--list` para textos largos. Repaso: `<span class="half-sticker half-sticker--corner"><span lang="ja">半額</span></span>` dentro del `.choice`.
- **b. Caja registradora**: `.register > .register__brand + .register__lcd(.register__status .register__prompt .register__ask .register__echo[ kana + .register__pending + .register__cursor ]) + input.register__input + .register__keys`. `.register.is-correct|.is-wrong`. `.register__status` solo se ve en esos estados (poner el texto, ej. COBRADO / REVISÁ).
- **c. Góndola**: `.shelf > .shelf__head + .shelf__cols > .shelf__col×2 > (button.box | button.tag)`. 5 hijos por columna (alinean con los estantes). `.is-selected .is-matched .is-wrong .is-dimmed`.
- **d. Nota con café**: `.note > .note__who + .note__text.jp (… <span class="blank is-active">&nbsp;</span> …) + .note__hint`; luego `.opts > button.opt`. `.blank.is-active|.is-correct|.is-wrong`; `.opt` con estados comunes.
- **e. Bandeja de fichas**: `.tray > .tray__prompt + .tray__line[data-empty="…"] + .tray__pool`; fichas `button.tile` (`.is-placed` en la línea; `.is-ghost` = hueco que deja en la bandeja; `.is-correct/.is-wrong`); `.tray__line.is-correct|.is-wrong`.
- **f. Etiquetadora**: `.printer > .printer__head(.printer__led) + .printer__io(.printer__in[.printer__cap .printer__verb .printer__gloss] .printer__arrow .printer__form[.printer__cap .form-badge]) + .printer__slot + .printer__out > input.printer__input | .printer__text`. `.printer.is-correct|.is-wrong`.
- **g. Pizarra de imanes**: `.magnet-board.magnet-board--lr|--tb|--enc|--single > button.zone.zone--a|zone--b[data-hint]` (`.is-filled .is-over .is-correct .is-wrong`; en `--enc`, `--a` es el envolvente y `--b` el interior). Pieza: `.magnet.magnet--1..4` (`.is-selected .is-ghost`). Piezas libres: `.magnet-tray`.
- **h. Sticker en la heladera**: `.fridge > .sticker > .sticker__badge + .sticker__glyph(--word para palabras largas) + .sticker__reading(.jp + .sticker__romaji) + .sticker__meaning + .sticker__mn(<strong>Truco</strong>…) + .sticker__ex(.jp + .sticker__ex-es)`.
- **i. Etiqueta trucha**: `.plabels > button.plabel > .plabel__key + .plabel__glyph(--word) [+ .plabel__sub]`; estados comunes.

## Feedback (al responder; aparece sticky abajo, anima solo)
```html
<section class="feedback [feedback--almost|feedback--wrong]" aria-live="polite">
  <div class="feedback__head"><span class="feedback__icon">✓</span><h3 class="feedback__title">¡Eso es!</h3></div>
  <div class="feedback__answer"><span class="feedback__answer-label">Respuesta</span><span class="jp" lang="ja">水をください。</span><span class="feedback__answer-es">Agua, por favor.</span></div>
  <p class="feedback__why">Una línea de porqué.</p>
  <div class="feedback__actions"><button class="btn btn--primary">Seguir</button></div>
</section>
```
Íconos sugeridos: ✓ acierto, ≈ casi, ↻ "vuelve más tarde". Nunca rojo ni "incorrecto".

## Tickets
- **Ticket del turno**: `.receipt > .receipt__head(.moon-mark .receipt__brand .receipt__meta) + hr.receipt__rule + dl.receipt__lines > .receipt__row(dt + span.receipt__dots + dd) + .receipt__row--total + .receipt__note + .receipt__foot(.receipt__barcode .receipt__code .stamp)`. Items: `.receipt__item`.
- **Sello**: `.stamp` (`<span class="stamp__big" lang="ja">済</span>texto`). Animar: agregar `.is-stamping` (`.is-pending` lo oculta antes).
- **Ticket raro**: `.rare-ticket > .rare-ticket__icon + div(.rare-ticket__eyebrow .rare-ticket__title .rare-ticket__desc .rare-ticket__no)`; `.is-locked`.
- **Nota en el vuelto**: `.change-note > .change-note__from + __es + __jp + __sign + .coin`.

## Piezas sueltas
- `.half-sticker` (`--lg`, `--corner`) · `.postit > .postit__from .postit__jp .postit__body`.
- Toast: `.toast-region > .toast(.toast__icon .toast__text)`; `.toast--celebrate|--soft`.
- Hoja: `.sheet-backdrop[.is-open] > .sheet > .sheet__grip + .sheet__title + …` (abrir/cerrar con `.is-open`).
- Tabs: `.tabs > button.tab[role=tab][aria-selected]`. Navegación inferior: `nav.navbar > a.navbar__item[aria-current="page"] > .navbar__icon + texto (+ .navbar__badge)` (5 destinos).
- Lista: `.list > .row(.row--link|.is-locked) > .row__icon + .row__main(.row__title .row__sub) + .row__end`.
- Interruptor: `label.toggle > input.toggle__input[type=checkbox] + .toggle__track + .toggle__text(.toggle__hint)`.
- Segmentado: `.seg(.seg--block) > button.seg__btn[aria-pressed]` (o `.is-on`).
- Anillo: `<div class="ring" style="--p:60"><span class="ring__val">3/5</span></div>` (`--sm`, `--lg`).
- Racha 7 días: `.streak-strip > .day(.is-done|.is-franco|.is-today|.is-future) > .day__dot + letra`.
- Mapa de calor: `.heat-head` + `.heat-grid > .heat[data-level=0..4]` (`.is-today`, `.is-empty` para relleno).

## Cuaderno de turnos
- Hoja: `.notebook > a.night.night--locked|--available|--progress|--done > .night__num + .avatar.avatar--sm + .night__main(.night__title .night__sub [.segbar.segbar--slim]) + .night__state(.night__go | .night__done | texto)`.
- Episodio de hoy: `.episode > .episode__top(.avatar--lg + div[.episode__eyebrow .episode__title .episode__who]) + .episode__hook(.jp) + .episode__perf + button.btn.btn--moon`; `.episode.is-seen`.

## Celebración (sin JS propio)
- Confeti: insertar `<div class="confetti" aria-hidden="true"><i></i>×12</div>` dentro de un padre `position:relative`; anima al insertarse y se apaga solo. Retirarlo del DOM después.
- Destellos: `.sparkle` sobre un título/ícono. Sello: ver Tickets.

## Utilidades
`.stack(--1|2|3|5|6)` columna con gap · `.cluster(--3|--between|--center)` fila que envuelve · `.grow` · `.mt-auto|3|4|5` · `.scroll-x` · `.visually-hidden` · `.eyebrow` `.small` `.tiny` `.muted` `.soft` `.num` `.center` `.nowrap` `.mono` `.hand` `.jp(--lg|--xl|--bold)` · `.screen(--tight)` · `.on-dark` · `.is-hidden`.
