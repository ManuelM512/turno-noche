import { h, storefront } from './dom.js';
import {
  parseAnkiFile, matchAnkiToCourse, applyAnkiImport, studyQueue, gradeFlashcard, previewIntervals,
  createDeck, renameDeck, deleteDeck, addCustomCard, updateCustomCard, deleteCustomCard, exportToAnkiTsv,
} from '../core/anki.js';

const button = (label, click, kind = 'secondary', ariaLabel) =>
  h('button.btn.btn--' + kind, { on: { click }, 'aria-label':ariaLabel }, label);
const label = (title, control) => h('label.anki-field', title, control);
const japanese = text => h('span', { lang:'ja' }, text);
const language = text => /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(text) ? 'ja' : 'es';
const mixed = text => String(text).split(/([\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー々]+)/u)
  .map((part,i) => i % 2 ? japanese(part) : part);
const option = (value, title) => h('option', { value, lang:language(title) }, title);

function textField(tag, value = '', attrs = {}) {
  const field = h(tag, { value, lang:language(value), ...attrs });
  field.addEventListener('input', () => { field.lang = language(field.value); });
  return field;
}

function sources(state, source) {
  const select = h('select', option('course','Curso de Turno Noche'), option('all','Todos mis mazos'),
    Object.values(state.anki.decks).map(d => option('deck:' + d.id, d.name)));
  select.value = source;
  return select;
}

function check(text, checked) {
  const control = h('input', { type:'checkbox', checked });
  return { control, row:h('label.anki-check',control,text) };
}

function reviewPanel(panel, app, session, commit) {
  const select = sources(app.state, session.source);
  const area = h('section.anki-stack');
  panel.append(label('¿Qué querés repasar?',select),area);
  let current, flipped;
  let request = 0;
  function stop() {
    request++;
    app.audio?.stopSpeaking?.();
  }
  function draw(focus = false) {
    area.replaceChildren();
    if (!current) {
      area.append(h('p',{role:'status'},'Estás al día. Podés elegir otro mazo o volver más tarde.'));
      if (focus) select.focus();
      return;
    }
    const flip = button([
      h('span.anki-word', { lang:'ja' },current.front),
      flipped && current.reading && japanese(current.reading),
      flipped && h('strong',mixed(current.back)),
      flipped && current.notes && h('span.small',mixed(current.notes)),
      h('span.small', flipped ? 'Volver al frente' : 'Ver respuesta'),
    ], turn);
    flip.classList.add('anki-face');
    area.append(flip,button('Escuchar',async () => {
      const id = ++request;
      const ok = await app.audio?.speak(current.reading || current.front).catch(() => false);
      if (id === request && !ok) app.toast('No hay voz japonesa disponible. Podés seguir leyendo.');
    }));
    if (flipped) {
      const times = previewIntervals(current.card, app.now());
      area.append(h('div.anki-grades', ['Otra vez','Difícil','Bien','Fácil'].map((title,i) =>
        button([title,h('small',times[i+1].label)],() => grade(i+1), i === 2 ? 'primary' : 'secondary'))));
    }
    area.append(h('p.small.soft','Espacio para dar vuelta la ficha. Con la respuesta a la vista, elegí del 1 al 4.'));
    if (focus) flip.focus();
  }
  function next(focus) {
    if (current) stop();
    [current] = studyQueue(app.state,app.content,{source:session.source,limit:1},app.now());
    flipped = false;
    draw(focus);
  }
  function turn() { flipped = !flipped; draw(true); }
  function grade(n) {
    if (!current || !flipped) return;
    if (commit(gradeFlashcard(app.state,current.ref,n,app.now()).state)) next(true);
  }
  select.addEventListener('change', () => { session.source = select.value; next(false); });
  next(false);
  function shortcut(event) {
    if (!current || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.isContentEditable || event.target.matches?.('input,textarea,select')) return;
    if (event.key === ' ' && !event.target.matches?.('button,a')) {
      event.preventDefault();
      turn();
    } else if (flipped && /^[1-4]$/.test(event.key)) {
      event.preventDefault();
      grade(+event.key);
    }
  }
  return { shortcut, stop };
}

function importPanel(panel, app, commit) {
  const file = h('input',{ type:'file', accept:'.apkg,.colpkg,.txt,.tsv,.csv,.json' });
  const paste = h('textarea',{ rows:5, lang:'ja', placeholder:'水    みず    agua' });
  const mode = h('select',option('keep-stronger','Conservar el progreso más avanzado'),
    option('only-unseen','Solo lo que todavía no vi'),option('overwrite','Reemplazar mi progreso'));
  const extras = check('Guardar las fichas sin coincidencia en mis mazos',true);
  const preview = h('div.anki-stack',{ role:'status' });
  let version = 0;
  function invalidate() { version++; preview.replaceChildren(); }
  file.addEventListener('change', () => { invalidate(); paste.value = ''; });
  paste.addEventListener('input', () => { invalidate(); file.value = ''; });
  async function inspect() {
    invalidate();
    const current = version;
    preview.textContent = 'Leyendo…';
    try {
      const f = file.files?.[0];
      const result = await parseAnkiFile(f ? {name:f.name,bytes:await f.arrayBuffer()} : {text:paste.value});
      if (current !== version) return;
      if (!result.entries.length) throw new Error('No encontré fichas. Elegí un archivo o pegá el texto.');
      const { matched, unmatched } = matchAnkiToCourse(result.entries,app.content);
      const sample = list => h('p', list.slice(0,6).map(e => h('span.anki-sample',japanese(e.front))));
      preview.replaceChildren(h('strong','En el curso · ' + matched.length),sample(matched.map(m=>m.entry)),
        h('strong','Sin coincidencia · ' + unmatched.length),sample(unmatched),
        ...result.warnings.map(w => h('p',w)),
        h('p.small','Las fichas sin historial no cambian tu progreso en el curso. En tus mazos, las nuevas empiezan de cero.'),
        button('Confirmar importación',() => {
          const {state, report} = applyAnkiImport(app.state,app.content,result,
            {mode:mode.value,importExtras:extras.control.checked},app.now());
          if (commit(state)) {
            invalidate();
            preview.textContent = 'Curso · ' + report.applied + ' actualizadas, ' + report.skipped +
              ' omitidas. Mazos propios · ' + report.extras + ' agregadas.';
          }
        },'primary'));
    } catch (e) {
      if (current === version) preview.textContent = e.message;
    }
  }
  panel.append(h('p','Usá un paquete compatible de Anki, un archivo de texto o JSON. Todo queda en este dispositivo.'),
    label('Archivo de Anki',file),label('O pegá el frente y el significado separados por tabulaciones',paste),
    label('Progreso del curso',mode),extras.row,button('Vista previa',inspect),preview);
}

function decksPanel(panel, app, session, commit) {
  const { decks, cards } = app.state.anki;
  const source = sources(app.state,session.source);
  const seen = check('Solo lo que ya vi',false);
  function download() {
    const text = exportToAnkiTsv(app.state,app.content,{source:source.value,onlySeen:seen.control.checked});
    const url = URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    const link = h('a',{href:url,download:'turno-noche-anki.txt'});
    document.body.append(link);
    try { link.click(); }
    finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url),4000);
    }
  }
  const name = textField('input','',{ type:'text', maxlength:100 });
  const error = h('p.small',{role:'alert'});
  function change(action, id, alert = error) {
    try {
      const result = action();
      if (!commit(result.state || result)) return;
      const selected = result.id && result.state.anki.decks[result.id] ? result.id : id;
      session.source = selected ? 'deck:' + selected : 'course';
      panel.replaceChildren();
      decksPanel(panel,app,session,commit);
    } catch (e) { alert.textContent = e.message; }
  }
  panel.append(h('h2','Exportar a Anki'),label('Contenido',source),seen.row,
    button('Descargar .txt',download,'primary'),h('p.small','Se exportan los textos y las etiquetas, sin el historial de repaso.'),
    h('h2','Mis mazos'),label('Nombre del mazo nuevo',name),
    button('Crear mazo',() => change(()=>createDeck(app.state,name.value))),error);
  if (!Object.keys(decks).length) return;
  const select = h('select',Object.values(decks).map(d=>option(d.id,d.name)));
  const editor = h('div.anki-stack');
  if (session.source.startsWith('deck:')) select.value = session.source.slice(5);
  panel.append(label('Elegí un mazo para editar',select),editor);
  function edit() {
    const id = select.value;
    const title = textField('input',decks[id].name);
    const renameError = h('p.small',{role:'alert'});
    const ask = (question,action,selected) => app.sheet({
      title: question, actions:[{label:'Cancelar',kind:'ghost'}, {label:'Borrar',kind:'primary',onClick:()=>change(action,selected)}],
    });
    const form = h('div.anki-stack');
    function fill(item = {}) {
      const front = h('textarea',{ lang:'ja', value:item.front || '', rows:2 });
      const reading = h('input',{ lang:'ja', value:item.reading || '' });
      const back = textField('textarea',item.back,{ rows:2 });
      const notes = textField('textarea',item.notes,{ rows:2 });
      const save = () => {
        const values = {front:front.value,reading:reading.value,back:back.value,notes:notes.value};
        if (!front.value.trim() || !back.value.trim()) {
          app.toast('Completá el frente y el significado.');
          return;
        }
        change(()=>item.id ? updateCustomCard(app.state,item.id,values) : addCustomCard(app.state,id,values),id);
      };
      form.replaceChildren(h('h3',item.id ? 'Editar ficha' : 'Nueva ficha'),
        label('Frente en japonés',front),label('Lectura',reading),label('Significado',back),label('Notas',notes),
        button(item.id ? 'Guardar cambios' : 'Agregar ficha',save,'primary'));
      if (item.id) {
        form.append(button('Cancelar edición',()=>fill()));
        front.focus();
      }
    }
    fill();
    const list = Object.values(cards).filter(item=>item.deckId === id);
    const rows = h('div.anki-stack');
    let offset = 0;
    function page() {
      rows.replaceChildren(...list.slice(offset,offset+20).map(item =>
        h('div.anki-row',japanese(item.front),button('Editar',()=>fill(item),'secondary','Editar '+item.front),
          button('Borrar',()=>ask('¿Borrás esta ficha?',()=>deleteCustomCard(app.state,item.id),id),
            'secondary','Borrar '+item.front))));
      if (offset) rows.append(button('Anteriores',()=>{ offset -= 20; page(); }));
      if (offset + 20 < list.length) rows.append(button('Siguientes',()=>{ offset += 20; page(); }));
    }
    page();
    editor.replaceChildren(label('Cambiar el nombre',title),
      button('Renombrar',()=>change(()=>renameDeck(app.state,id,title.value),id,renameError)),renameError,
      button('Borrar mazo',()=>ask('¿Borrás el mazo y todas sus fichas?',()=>deleteDeck(app.state,id))),
      form,h('h3','Fichas · ' + list.length),rows);
  }
  select.addEventListener('change',edit);
  edit();
}

export const ankiScreen = {
  id:'anki', path:'anki', navbar:true,
  mount(view, app) {
    const tabs = h('nav.anki-tabs',{ 'aria-label':'Anki' });
    const panel = h('section.anki-stack');
    const session = { source:'course' };
    const main = h('main.screen.anki',h('h1','Anki'),tabs,panel);
    view.root.append(storefront({label:'Anki'}),main);
    function commit(state) {
      const previous = app.state;
      if (app.commit(state).ok) return true;
      // commit cambia también la partida en memoria aunque falle la escritura.
      app.commit(previous);
      return false;
    }
    let review;
    const buttons = ['Repasar','Importar','Mazos y exportar'].map((title,i)=>button(title,()=>open(i)));
    tabs.append(...buttons);
    function open(index) {
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(index === i)));
      review?.stop();
      panel.replaceChildren();
      review = index === 0 ? reviewPanel(panel,app,session,commit) : null;
      if (index === 1) importPanel(panel,app,commit);
      if (index === 2) decksPanel(panel,app,session,commit);
    }
    open(0);
    const key = event => review?.shortcut(event);
    document.addEventListener('keydown',key);
    return () => {
      review?.stop();
      document.removeEventListener('keydown',key);
    };
  },
};

export default ankiScreen;
