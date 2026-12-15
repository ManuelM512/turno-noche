import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
import { defaultState, migrate, exportSave, importSave } from '../js/core/store.js';

function collection(size = 512) {
  const dir = mkdtempSync(join(tmpdir(), 'konbini-'));
  const path = join(dir, 'collection.anki21');
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA page_size=${size};
      CREATE TABLE col(crt integer, decks text, models text);
      INSERT INTO col VALUES(1600000000,'{"7":{"name":"Tokio"}}','{"1":{"flds":[{"name":"Front"},{"name":"Back"}]}}');
      CREATE TABLE notes("id" integer primary key, mid integer, tags text, flds text);
      CREATE TABLE cards(id integer primary key, nid integer, did integer, ord integer, type integer, queue integer, due integer, ivl integer, factor integer, reps integer, lapses integer, data text);
      INSERT INTO cards VALUES(11,1,7,0,2,2,40,20,2500,8,1,'');
      INSERT INTO cards VALUES(12,2,7,0,2,2,41,12,0,6,2,'{"s":14.5,"d":4}');
      INSERT INTO cards VALUES(13,3,7,0,0,-1,3,0,0,0,0,'');`);
    const insert = db.prepare('INSERT INTO notes VALUES(?,1,?,?)');
    db.exec('BEGIN');
    for (let i = 1; i <= 140; i++) insert.run(i, ' viaje ', ['水','駅','橋'][i-1] + '\x1f' + (i === 1 ? 'agua' : '駅'.repeat(600)));
    db.exec('COMMIT');
    return readFileSync(path);
  } finally {
    db.close();
    rmSync(dir, { recursive: true });
  }
}

test('SQLite recorre páginas interiores y overflow, recupera rowid y enteros negativos', async () => {
  const { readSqliteTables } = await import('../js/core/anki-apkg.js');
  for (const size of [512, 65536]) {
    const { notes, cards } = readSqliteTables(collection(size));
    assert.equal(notes.rows[139][0], 140);
    assert.ok(notes.rows[139][3].endsWith('駅'.repeat(600)));
    assert.equal(cards.rows[2][5], -1);
  }
  assert.throws(() => readSqliteTables(new Uint8Array(50)), /SQLite/);
});

function zip(files, method = 0) {
  const chunks = [], directory = [];
  let offset = 0;
  for (const [name, bytes] of Object.entries(files)) {
    const compressed = method ? deflateRawSync(bytes) : bytes;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local[4] = 20;
    local[6] = 8;
    local[8] = method;
    local.writeUInt16LE(name.length, 26);
    const descriptor = Buffer.alloc(16);
    [0x08074b50, crc32(bytes), compressed.length, bytes.length].forEach((n,i) => descriptor.writeUInt32LE(n, i*4));
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central[4] = 20;
    local.copy(central, 6, 4, 30);
    descriptor.copy(central, 16, 4);
    central.writeUInt32LE(offset, 42);
    directory.push(central, Buffer.from(name));
    chunks.push(local, Buffer.from(name), compressed, descriptor);
    offset += 30 + name.length + compressed.length + 16;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...directory, end]);
}

for (const method of [0,8]) test('APKG con descriptor y método ' + method, async () => {
  const { parseApkg } = await import('../js/core/anki-apkg.js');
  const pkg = await parseApkg(zip({ [method ? 'collection.anki21' : 'collection.anki2']: collection() }, method));
  assert.equal(pkg.colCrt, 1600000000);
  assert.equal(pkg.decks[7].name, 'Tokio');
  assert.equal(pkg.notes[0].flds, '水\x1fagua');
  assert.equal(pkg.cards[1].data.s, 14.5);
  assert.equal(pkg.cards[0].ivl, 20);
  assert.equal(pkg.cards[2].queue, -1);
});

test('rechaza ZIP roto y zstd aun con base señuelo', async () => {
  const { parseApkg } = await import('../js/core/anki-apkg.js');
  await assert.rejects(parseApkg(new Uint8Array(20)), /ZIP/);
  const magic = Buffer.from([40,181,47,253]);
  await assert.rejects(parseApkg(zip({'collection.anki2': collection(), 'collection.anki21b': magic})), /Compatibilidad/);
  await assert.rejects(parseApkg(zip({'collection.anki21': magic})), /zstd/);
});

const api = () => import('../js/core/anki.js');
test('DEFLATE funciona sin iterador asíncrono de ReadableStream', async t => {
  const { parseAnkiFile } = await api();
  const proto = ReadableStream.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto,Symbol.asyncIterator);
  delete proto[Symbol.asyncIterator];
  t.after(()=>Object.defineProperty(proto,Symbol.asyncIterator,descriptor));
  const bytes = zip({'collection.anki21':collection()},8);
  assert.equal((await parseAnkiFile({bytes})).entries.length,3);
});

test('conserva la primera columna de frente con contenido', async () => {
  const a = await api();
  const result = a.parseAnkiText('#columns:Word\tKanji\tMeaning\nありがとう\t\tgracias\n\t水\tagua\n駅\t別\testación');
  assert.deepEqual(result.entries.map(e=>e.front),['ありがとう','水','駅']);
});

test('distingue texto delimitado con corchetes o llaves de JSON inválido', async () => {
  const a = await api();
  for (const text of ['[水]\tagua','{水},agua','[水];agua','[N5] 水\tagua']) {
    assert.equal(a.parseAnkiText(text).entries[0].back,'agua');
  }
  await assert.rejects(a.parseAnkiFile({name:'datos.json',text:'[水],agua'}),/JSON/);
  assert.throws(()=>a.parseAnkiText('[{"front":"水",}]'),/JSON/);
});

test('dos kanji homófonos no comparten progreso por su lectura', async () => {
  const a = await api();
  const course = {items:{palillos:{jp:'箸',kana:'はし'}}};
  const result = a.matchAnkiToCourse([{front:'橋',reading:'はし'},{front:'はし'}],course);
  assert.deepEqual(result.unmatched.map(e=>e.front),['橋']);
  assert.equal(result.matched[0].id,'palillos');
});

for (const mode of ['keep-stronger','only-unseen','overwrite']) {
  test(mode+' sin historial no introduce fichas ni reinicia repasos', async () => {
    const a = await api();
    const base = defaultState(now);
    base.seen['v:水'] = 123;
    base.cards['v:水|r'] = a.ankiCardToFsrs(sched,now);
    const entries = [{front:'駅'},{front:'水',sched:{type:0}},{front:'円',sched:{type:0}}];
    const result = a.applyAnkiImport(base,content,{entries},{mode},now);
    assert.deepEqual(result.state,base);
    assert.deepEqual(result.report,{applied:0,skipped:3,extras:0});
  });
  test(mode+' elige la mayor estabilidad por ítem independientemente del orden', async () => {
    const a = await api();
    const rows = [{type:0},sched,{...sched,data:{s:27,d:3}}].map(sched=>({front:'駅',sched}));
    for (const entries of [rows,rows.slice().reverse(),[rows[1],rows[2],rows[0]]]) {
      const result = a.applyAnkiImport(defaultState(now),content,{entries},{mode},now);
      assert.equal(result.state.cards['j:駅|r'].s,27);
      assert.deepEqual(result.report,{applied:1,skipped:2,extras:0});
    }
  });
}

test('COLPKG en ArrayBuffer pasa del ZIP a la partida y al repaso con fechas de la colección', async () => {
  const a = await api();
  const bytes = Uint8Array.from(zip({'collection.anki21':collection(), media:Buffer.from('{}')},8)).buffer;
  const result = await a.parseAnkiFile({name:'viaje.colpkg',bytes});
  const {state,report} = a.applyAnkiImport(defaultState(now),content,result,{},now);
  assert.deepEqual(report,{applied:2, skipped:0, extras:1});
  const saved = importSave(exportSave(state));
  assert.deepEqual(saved.anki,state.anki);
  assert.equal(saved.cards['v:水|r'].due,1600000000000+40*day);
  assert.equal(saved.cards['j:駅|r'].s,14.5);
  assert.equal(saved.cards['j:駅|r'].d,4);
  const [extra] = a.studyQueue(saved,content,{source:'all'},now);
  assert.equal(extra.front,'橋');
  assert.equal(extra.card.state,'new');
  assert.deepEqual(extra.tags,['viaje']);
});

test('una nota con varias plantillas conserva el repaso más avanzado sin duplicar extras', async () => {
  const a = await api();
  const note = { front:'空', deck:'Viaje', back:'cielo' };
  const entries = [{...note,sched:{type:0}}, {...note,sched}];
  const {state,report} = a.applyAnkiImport(defaultState(now),content,{entries},{mode:'keep-stronger'},now);
  assert.equal(report.extras,1);
  const [item] = Object.values(state.anki.cards);
  assert.equal(item.card.s,12);
  const graded = a.gradeFlashcard(state,{source:'all',id:item.id},4,now+20*day).state;
  const again = a.applyAnkiImport(graded,content,{entries},{mode:'keep-stronger'},now+20*day);
  assert.deepEqual(again.state.anki,graded.anki);
});

test('SQLite recupera el id de notas con PRIMARY KEY al final de la tabla', async () => {
  const { readSqliteTables } = await import('../js/core/anki-apkg.js');
  const dir = mkdtempSync(join(tmpdir(), 'konbini-pk-'));
  const path = join(dir, 'collection.anki2');
  const db = new DatabaseSync(path);
  try {
    db.exec("CREATE TABLE notes (`id` INTEGER NOT NULL, flds TEXT DEFAULT 'a,b', PRIMARY KEY (`id`)); INSERT INTO notes(id) VALUES(-31)");
    const { notes } = readSqliteTables(readFileSync(path));
    assert.deepEqual(notes.rows, [[-31, 'a,b']]);
    assert.deepEqual(notes.columns, ['id','flds']);
  } finally {
    db.close();
    rmSync(dir, { recursive:true });
  }
});

test('CSV detecta el separador fuera de las comillas y conserva comas y entidades HTML', async () => {
  const { parseAnkiText } = await api();
  const [row] = parseAnkiText('水;"agua, fría";viaje').entries;
  assert.equal(row.front, '水');
  assert.equal(row.back, 'agua, fría');
  assert.equal(parseAnkiText('水,agua &amp; hielo').entries[0].back, 'agua & hielo');
});

test('cada ficha del curso real vuelve a su propio ítem al reimportar el TSV', async () => {
  const { loadContent } = await import('../js/core/content.js');
  const course = await loadContent(async path => JSON.parse(readFileSync(new URL('../'+path, import.meta.url))));
  const a = await api();
  const { entries } = a.parseAnkiText(a.exportToAnkiTsv(defaultState(now), course));
  const ids = Object.keys(course.items);
  const { matched } = a.matchAnkiToCourse(entries, course);
  assert.equal(matched.length, ids.length);
  matched.forEach(({ id }, i) => assert.equal(id, ids[i]));
});

test('TSV de Anki respeta columnas, etiquetas, mazo y HTML', async () => {
  const { parseAnkiText, stripAnkiHtml } = await api();
  const { entries } = parseAnkiText('#separator:tab\n#html:true\n#tags:uno\n#deck column:1\n#tags column:5\n#columns:Deck\tFront\tBack\tReading\tTags\nViaje\t<b>水</b>[sound:m.mp3]\tagua\tみず\tdos');
  assert.equal(entries[0].front, '水');
  assert.equal(entries[0].reading, 'みず');
  assert.equal(entries[0].back, 'agua');
  assert.deepEqual(entries[0].tags, ['uno','dos']);
  assert.equal(entries[0].deck, 'Viaje');
  assert.equal(stripAnkiHtml('a&amp;b &#x6c34;'), 'a&b 水');
});

test('CSV multilínea y JSON con programación', async () => {
  const { parseAnkiText, parseAnkiFile } = await api();
  const csv = await parseAnkiFile({ name: 'test.csv', bytes: new TextEncoder().encode('水,"agua, ""fría""\ncon hielo"') });
  assert.equal(csv.entries[0].back, 'agua, "fría"\ncon hielo');
  const json = parseAnkiText('[{"jp":"水","kana":"みず","es":["agua"],"type":2,"ivl":9}]');
  assert.equal(json.entries[0].sched.ivl, 9);
  assert.equal(json.entries[0].back, 'agua');
  assert.throws(() => parseAnkiText('[{'), /JSON/);
});

test('paquete sin extensión une notas y programación por nid', async () => {
  const { parseAnkiFile } = await api();
  const { entries } = await parseAnkiFile({ bytes: zip({'collection.anki21':collection()},8) });
  assert.equal(entries[0].back, 'agua');
  assert.equal(entries[1].sched.data.d, 4);
  assert.equal(entries[1].deck, 'Tokio');
  assert.equal(entries[0].colCrt, 1600000000);
});

const content = { items: {
  'v:水': { jp:'水', kana:'みず', es:['agua'] },
  'j:駅': { ch:'駅', es:['estación'] },
  'v:〜円': { jp:'〜円', kana:'えん', es:['yenes'] },
} };
const now = 1700000000000;
const day = 86400000;
const sched = { type:2, ivl:12, factor:2500, reps:5, lapses:1, due:40 };
test('cruza escritura, katakana, kanji y prefijos', async () => {
  const a = await api();
  const { matched, unmatched } = a.matchAnkiToCourse(['水','ミズ','駅','円','空'].map(front => ({front})), content);
  assert.deepEqual(matched.map(m => m.id), ['v:水','v:水','j:駅','v:〜円']);
  assert.equal(unmatched[0].front,'空');
});

test('convierte SM-2 y FSRS, conserva fechas, nuevas y reaprendizaje', async () => {
  const { ankiCardToFsrs: convert } = await api();
  assert.deepEqual(convert(sched,now), { state:'review', last:now, due:now+12*day, reps:5, lapses:1, s:12, d:5 });
  const native = convert({...sched,data:'{"s":18.5,"d":4.3}'},now,{ colCrt:1600000000 });
  assert.equal(native.s,18.5);
  assert.equal(native.d,4.3);
  assert.equal(native.due,1600000000000+40*day);
  assert.equal(native.last,native.due-12*day);
  assert.equal(convert({type:0},now).state,'new');
  for (const type of [1,3]) {
    const card = convert({type,queue:1,due:1700000060},now);
    assert.equal(card.state,'learning');
    assert.equal(card.due,now+60000);
  }
});

test('mazos y fichas sobreviven al guardado, edición y borrado en cascada', async () => {
  const a = await api();
  const base = defaultState(now);
  assert.deepEqual(base.anki, {decks:{}, cards:{}});
  const deck = a.createDeck(base,'Viaje');
  const add = a.addCustomCard(deck.state, deck.id, {front:'水', back:'agua', tags:['uno']});
  const renamed = a.renameDeck(add.state,deck.id,'Tokio');
  const edited = a.updateCustomCard(renamed,add.id,{reading:'みず'});
  assert.equal(edited.anki.cards[add.id].reading,'みず');
  assert.equal(edited.anki.decks[deck.id].name,'Tokio');
  assert.deepEqual(importSave(exportSave(edited)).anki,edited.anki);
  assert.deepEqual(a.deleteCustomCard(edited,add.id).anki.cards,{});
  assert.deepEqual(a.deleteDeck(edited,deck.id).anki,base.anki);
  assert.equal(add.state.anki.cards[add.id].reading,'');
  assert.throws(()=>a.createDeck(base,' '), /nombre/);
  assert.throws(()=>a.gradeFlashcard(base,{source:'all',id:add.id},3,now),/ficha/);
});

test('migración conserva partidas v1 y descarta fichas huérfanas', () => {
  const old = defaultState(now);
  delete old.anki;
  old.seen.x = 45;
  assert.deepEqual(migrate(old),{...old,anki:{decks:{},cards:{}}});
  assert.deepEqual(migrate({...old,anki:{decks:null,cards:{x:{front:'A',deckId:'y'}}}}).anki.cards,{});
});

for (const mode of ['only-unseen','overwrite','keep-stronger']) test('importación pura '+mode, async () => {
  const a = await api();
  const base = defaultState(now);
  base.seen['v:水'] = 99;
  base.cards['v:水|r'] = a.ankiCardToFsrs({...sched,ivl:20},now);
  const before = structuredClone(base);
  const extra = {front:'空',back:'cielo',sched};
  const result = {entries:[{front:'水',sched},{front:'駅',sched},extra,extra]};
  const opts = { mode, importExtras:true };
  const { state, report } = a.applyAnkiImport(base,content,result,opts,now);
  assert.deepEqual(base,before);
  assert.equal(state.cards['v:水|r'].s, mode === 'overwrite' ? 12 : 20);
  assert.equal(state.seen['v:水'],99);
  assert.equal(state.seen['j:駅'],now);
  assert.equal(report.extras,1);
  assert.equal(Object.values(state.anki.cards)[0].card.s,12);
  assert.equal(a.applyAnkiImport(state,content,result,opts,now).report.extras,0);
});

test('keep-stronger mejora una ficha débil y permite omitir extras', async () => {
  const a = await api();
  const base = defaultState(now);
  base.cards['v:水|r'] = a.ankiCardToFsrs({...sched,ivl:2},now);
  const {state} = a.applyAnkiImport(base,content,{entries:[{front:'水',sched},{front:'空'}]}, {importExtras:false}, now);
  assert.equal(state.cards['v:水|r'].s,12);
  assert.deepEqual(state.anki,base.anki);
});

test('cola vencida primero, respeta pausas y anticipa exactamente cada nota', async () => {
  const a = await api();
  const base = defaultState(now);
  base.cards['j:駅|r'] = {...a.ankiCardToFsrs({...sched,ivl:45},now),due:now-1};
  base.cards['v:〜円|r'] = {...base.cards['j:駅|r'],pausedUntil:now+day};
  const queue = a.studyQueue(base,content,{source:'course'},now);
  assert.deepEqual(queue.map(c=>c.id),['j:駅','v:水']);
  assert.equal(a.studyQueue(base,content,{source:'course',includeNew:false},now).length,1);
  assert.equal(a.studyQueue(base,content,{source:'course',limit:1},now).length,1);
  const preview = a.previewIntervals(queue[0].card,now);
  for (const grade of [1,2,3,4]) {
    const {state,nextCard} = a.gradeFlashcard(base,queue[0].ref,grade,now);
    assert.deepEqual(nextCard,state.cards['j:駅|r']);
    assert.equal(state.seen['j:駅'],now);
    assert.equal(preview[grade].due,nextCard.due);
    assert.ok(preview[grade].label);
  }
  assert.deepEqual(base.seen,{});
});

test('repaso propio y exportación TSV con campos especiales', async () => {
  const a = await api();
  const deck = a.createDeck(defaultState(now),'Viaje');
  const item = {front:'水', reading:'みず', back:'agua', notes:'a\tb\n"c"',tags:['viaje','N5']};
  const {state,id} = a.addCustomCard(deck.state,deck.id,item);
  const source = 'deck:'+deck.id;
  const [view] = a.studyQueue(state,content,{source},now);
  const graded = a.gradeFlashcard(state,view.ref,3,now).state;
  assert.equal(graded.anki.cards[id].card.reps,1);
  assert.deepEqual(graded.cards,{});
  assert.equal(a.studyQueue(graded,content,{source:'all'},now).length,0);
  const tsv = a.exportToAnkiTsv(graded,content,{source});
  assert.ok(tsv.startsWith('#separator:tab\n#html:false\n#tags column:5'));
  assert.deepEqual(a.parseAnkiText(tsv).entries[0],{...item,deck:'',sched:null,colCrt:undefined});
  graded.seen['j:駅'] = now;
  assert.equal(a.parseAnkiText(a.exportToAnkiTsv(graded,content,{onlySeen:true})).entries.length,1);
});

test('Anki está disponible desde el local, ajustes y caché sin conexión', async () => {
  const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
  for (const path of ['home','ajustes']) assert.match(read('js/ui/'+path+'.js'),/#\/anki/);
  assert.match(read('js/ui/routes.js'),/registerScreen\(ankiScreen\)/);
  assert.match(read('index.html'),/css\/anki.css/);
  assert.match(read('sw.js'),/turno-noche-v11/);
  for (const file of ['css/anki.css','js/core/anki.js','js/core/anki-apkg.js','js/ui/anki.js']) {
    assert.ok(read('sw.js').includes('./'+file));
    assert.ok(read(file).length);
  }
});

async function screen(t) {

  class Element extends EventTarget {
    children = [];
    classList = {add() {}};
    dataset = {};
    value = '';
    constructor(tag) { super(); this.tagName = tag.toUpperCase(); }
    append(...nodes) {
      this.children.push(...nodes);
      if (this.tagName === 'SELECT' && !this.value) this.value = this.children[0].value;
    }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(k,v) { this[k] = k === 'checked' ? true : v; }
    remove() { document.body.children = document.body.children.filter(n=>n!==this); }
    hasAttribute(k) { return k in this; }
    querySelector() { return null; }
    matches() { return this.tagName === 'TEXTAREA'; }
    focus() {}
    click() {
      if (this.tagName === 'A') document.download = document.body.children.includes(this) && this.download;
      this.dispatchEvent(new Event('click'));
    }
    get textContent() { return this.children.map(n=>n.textContent ?? n).join(''); }
    set textContent(v) { this.children = [v]; }
    all() { return [this,...this.children.flatMap(n=>n instanceof Element ? n.all() : [])]; }
  }
  globalThis.Node = Element;
  globalThis.document = Object.assign(new EventTarget(),{createElement:tag=>new Element(tag),createTextNode:s=>s});
  document.body = new Element('body');
  t.after(()=>{ delete globalThis.Node; delete globalThis.document; });
  const { ankiScreen } = await import('../js/ui/anki.js');
  const root = new Element('div');
  const app = {content,state:defaultState(now),now:()=>now,toast(){},
    commit(s){this.state=s;return {ok:true};},audio:{speak:async s=>{app.spoken=s;return true;}}};
  const dispose = ankiScreen.mount({root},app);
  const button = s => root.all().find(n=>n.tagName==='BUTTON' && n.textContent.includes(s));
  const key = key => document.dispatchEvent(Object.assign(new Event('keydown'),{key}));
  return {app,root,button,key,dispose};
}

test('el repaso separa el japonés en notas mixtas y limita los anuncios', async t => {
  const {app,root,button,key,dispose} = await screen(t);
  app.content = {items:{agua:{jp:'水',note:'Se lee みず en este caso.'}}};
  button('Repasar').click();
  key(' ');
  assert.ok(root.all().some(n=>n.lang==='ja' && n.textContent==='みず'));
  assert.ok(!root.all().some(n=>n.lang==='ja' && n.textContent.includes('Se lee')));
  assert.ok(!root.all().some(n=>n['aria-live'] && n.textContent.includes('Escuchar')));
  dispose();
});

test('cancelar audio al repetir, cambiar pestaña o salir no muestra un error', async t => {
  const {app,button,dispose} = await screen(t);
  let finish, errors = 0, stops = 0;
  app.toast = ()=>errors++;
  app.audio.speak = ()=>new Promise(resolve=>{ finish?.(false); finish = resolve; });
  app.audio.stopSpeaking = ()=>{ stops++; finish?.(false); };
  button('Escuchar').click();
  button('Escuchar').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(errors,0);
  finish(false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(errors,1);
  button('Escuchar').click();
  button('Importar').click();
  assert.equal(stops,1);
  button('Repasar').click();
  button('Escuchar').click();
  dispose();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(stops,2);
  assert.equal(errors,1);
});

test('descarga desde el documento y libera el enlace y el Blob', async t => {
  const {button,dispose} = await screen(t);
  button('Mazos y exportar').click();
  const revoke = t.mock.method(URL,'revokeObjectURL');
  t.mock.timers.enable({apis:['setTimeout']});
  button('Descargar').click();
  assert.equal(document.download,'turno-noche-anki.txt');
  assert.equal(document.body.children.length,0);
  t.mock.timers.tick(3999);
  assert.equal(revoke.mock.callCount(),0);
  t.mock.timers.tick(1);
  assert.equal(revoke.mock.callCount(),1);
  dispose();
});

test('pantalla permite escuchar, voltear, calificar y confirmar tras previsualizar', async t => {
  const {app,root,button,key,dispose} = await screen(t);
  button('Escuchar').click();
  assert.equal(app.spoken,'みず');
  key('3');
  assert.deepEqual(app.state.cards,{});
  key(' ');
  assert.match(root.textContent,/agua/);
  key('3');
  assert.equal(app.state.cards['v:水|r'].reps,1);
  button('Importar').click();
  root.all().find(n=>n.tagName==='TEXTAREA').value = '駅\testación\n空\tcielo';
  button('Vista previa').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.state.seen['j:駅'],undefined);
  const previous = app.state;
  const commit = app.commit;
  app.commit = function (s) { this.state = s; return { ok: s === previous }; };
  button('Confirmar').click();
  assert.equal(app.state, previous);
  app.commit = commit;
  button('Confirmar').click();
  assert.equal(app.state.seen['j:駅'],undefined);
  assert.deepEqual(Object.values(app.state.anki.cards).map(c=>c.front),['空']);
  button('Mazos y exportar').click();
  assert.match(root.textContent,/Descargar/);
  const inputs = () => root.all().filter(n => n.tagName === 'INPUT');
  inputs().find(n => n.type === 'text').value = 'Viaje';
  button('Crear mazo').click();
  inputs().find(n=>n.value==='Viaje').value = ' ';
  button('Renombrar').click();
  const editor = root.all().find(n=>n.children.includes(button('Renombrar')));
  assert.ok(editor.children.some(n=>n.role==='alert' && n.textContent.includes('nombre')));
  const fields = () => root.all().filter(n => n.tagName === 'TEXTAREA');
  assert.equal(fields().length, 3, 'frente, significado y notas admiten saltos de línea');
  fields()[0].value = '空\nそら';
  fields()[1].value = 'cielo\naire';
  fields()[2].value = '例';
  button('Agregar ficha').click();
  assert.equal(button('Editar')['aria-label'],'Editar 空\nそら');
  assert.ok(root.all().some(n=>n['aria-label']==='Borrar 空\nそら'));
  button('Editar').click();
  assert.equal(fields()[0].value, '空\nそら');
  assert.equal(fields()[1].value, 'cielo\naire');
  assert.equal(fields()[2].lang, 'ja');
  fields()[1].value = 'cielo';
  button('Guardar cambios').click();
  assert.ok(Object.values(app.state.anki.cards).some(c => c.back === 'cielo' && c.notes === '例'));
  dispose();
});

test('no importa un ZIP con datos alterados aunque el directorio sea válido', async () => {
  const { readZipEntries } = await import('../js/core/anki-apkg.js');
  const bad = zip({x:Buffer.from('datos')});
  bad[31] ^= 1;
  await assert.rejects(readZipEntries(bad), /ZIP/);
});

test('un campo malformado de un mazo no impide recuperar el resto de la partida', () => {
  const base = defaultState(now);
  base.seen['v:水'] = now;
  base.anki.decks.d = {name:'Viaje'};
  base.anki.cards.c = {deckId:'d',front:'空',back:{toString:null},card:{s:2,d:{toString:null},state:'review'}};
  const loaded = importSave(exportSave(base));
  assert.equal(loaded.seen['v:水'],now);
  assert.equal(loaded.anki.cards.c.back,'');
  assert.equal(loaded.anki.cards.c.card.state,'new');
});

test('exportación/importación mantiene notas que empiezan con corchetes y separadores', async () => {
  const a = await api();
  const deck = a.createDeck(defaultState(now),'Prueba');
  const {state} = a.addCustomCard(deck.state,deck.id,{front:'[水]', back:'agua'});
  const result = a.parseAnkiText(a.exportToAnkiTsv(state,content,{source:'all'}));
  assert.equal(result.entries[0].front,'[水]');
});
