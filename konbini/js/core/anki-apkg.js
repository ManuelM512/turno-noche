const decoder = new TextDecoder();
const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

function check(ok) {
  if (!ok) throw new Error('La base SQLite está dañada o tiene un formato incompatible.');
}

// SQLite usa varints de hasta nueve bytes. El último aporta ocho bits.
function cursor(bytes, offset) {
  return {
    get pos() { return offset; },
    varint() {
      let n = 0n;
      for (let i = 0; i < 9; i++) {
        const b = bytes[offset++];
        check(b !== undefined);
        if (i === 8) return Number(BigInt.asIntN(64, n * 256n + BigInt(b)));
        n = n * 128n + BigInt(b & 127);
        if (b < 128) return Number(n);
      }
    },
  };
}

function record(bytes) {
  const header = cursor(bytes, 0);
  const end = header.varint();
  check(end >= header.pos && end <= bytes.length);
  let at = end;
  const row = [];
  while (header.pos < end) {
    const type = header.varint();
    check(type >= 0 && type !== 10 && type !== 11 && header.pos <= end);
    const size = type < 10 ? [0,1,2,3,4,6,8,8,0,0][type] : Math.floor((type - 12) / 2);
    const start = at;
    at += size;
    check(at <= bytes.length);
    if (!type) row.push(null);
    else if (type < 7) {
      let value = view(bytes).getInt8(start);
      for (let i = start + 1; i < at; i++) value = value * 256 + bytes[i];
      row.push(value);
    } else if (type === 7) row.push(view(bytes).getFloat64(start));
    else if (type < 10) row.push(type - 8);
    else {
      const data = bytes.subarray(start, at);
      row.push(type % 2 ? decoder.decode(data) : data);
    }
  }
  return row;
}

// Una coma dentro de una expresión o de un literal no separa columnas.
function tableSchema(sql) {
  check(typeof sql === 'string' && sql.includes('('));
  const defs = [];
  let start = sql.indexOf('(') + 1, depth = 0, quote = '';
  for (let i = start; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (/["'\x60\[]/.test(c)) quote = c === '[' ? ']' : c;
    else if (c === '(') depth++;
    else if (c === ')' && depth) depth--;
    else if (!depth && (c === ',' || c === ')')) {
      defs.push(sql.slice(start, i).trim());
      if (c === ')') break;
      start = i + 1;
    }
  }
  const fields = defs.filter(s => !/^(primary|constraint|unique|check|foreign)\b/i.test(s));
  const unquote = s => s.replace(/["'\x60\[\]]/g, '');
  const columns = fields.map(s => unquote(s.split(/\s/)[0]));
  const constraint = defs.find(s => /^(constraint\b.*)?primary\s+key\s*\(/i.test(s));
  const key = constraint && unquote(constraint.slice(constraint.indexOf('(')+1, -1).trim());
  const pk = fields.findIndex((s,i) => /^\S+\s+integer\b/i.test(s) &&
    (columns[i] === key || /\bprimary\s+key\b(?!\s+desc\b)/i.test(s)));
  return { columns, pk };
}

export function readSqliteTables(bytes, onlyTables) {
  check(decoder.decode(bytes.subarray(0, 16)) === 'SQLite format 3\0' && bytes.length >= 100);
  const db = view(bytes);
  const size = db.getUint16(16) === 1 ? 65536 : db.getUint16(16);
  const usable = size - bytes[20];
  check(usable >= 480 && !(size & (size - 1)) && db.getUint32(56) === 1);
  const visited = new Set();
  function page(id) {
    check(id > 0 && id * size <= bytes.length && !visited.has(id));
    visited.add(id);
    return (id - 1) * size;
  }

  function table(root, pk = -1) {
    const rows = [];
    function walk(id, depth) {
      check(depth < 32);
      const base = page(id);
      const end = base + usable;
      const head = base + (id === 1 ? 100 : 0);
      const leaf = bytes[head] === 13;
      check(leaf || bytes[head] === 5);
      const count = db.getUint16(head + 3);
      const pointers = head + (leaf ? 8 : 12);
      check(pointers + count * 2 <= end);
      const cells = new Set();
      for (let i = 0; i < count; i++) {
        const start = base + db.getUint16(pointers + i * 2);
        check(start >= pointers + count * 2 && start + 4 <= end && !cells.has(start));
        cells.add(start);
        if (!leaf) {
          walk(db.getUint32(start), depth + 1);
          continue;
        }
        const cell = cursor(bytes, start);
        const length = cell.varint();
        const rowid = cell.varint();
        check(length > 0 && length <= bytes.length);
        let data = bytes.subarray(cell.pos, cell.pos + length);
        if (length > usable - 35) {
          // Distribución del payload local de una hoja de tabla, según SQLite.
          const min = Math.floor((usable - 12) * 32 / 255) - 23;
          const k = min + (length - min) % (usable - 4);
          let copied = k <= usable - 35 ? k : min;
          check(cell.pos + copied + 4 <= end);
          let next = db.getUint32(cell.pos + copied);
          data = new Uint8Array(length);
          data.set(bytes.subarray(cell.pos, cell.pos + copied));
          while (copied < length) {
            const offset = page(next);
            const n = Math.min(usable - 4, length - copied);
            data.set(bytes.subarray(offset + 4, offset + 4 + n), copied);
            copied += n;
            next = db.getUint32(offset);
          }
        } else check(cell.pos + length <= end);
        const row = record(data);
        if (pk >= 0 && row[pk] === null) row[pk] = rowid;
        rows.push(row);
      }
      if (!leaf) walk(db.getUint32(head + 8), depth + 1);
    }
    walk(root, 0);
    return rows;
  }

  const result = {};
  for (const [type, name, , root, sql] of table(1)) {
    if (type !== 'table' || (onlyTables && !onlyTables.includes(name))) continue;
    const { columns, pk } = tableSchema(sql);
    Object.defineProperty(result, name, { enumerable: true, value: { columns, rows: table(root, pk) } });
  }
  return result;
}

const modern = 'Anki usa zstd (.anki21b). Exportá con «Compatibilidad con versiones anteriores (Anki 2.1)» o como .txt.';
const limit = 128 * 1024 * 1024;

const crcTable = Uint32Array.from({ length:256 }, (_, index) => {
  let crc = index;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc;
});

function checksum(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

async function inflate(data, size) {
  if (typeof DecompressionStream === 'undefined' && globalThis.process?.versions?.node) {
    const { inflateRawSync } = await import('node:zlib');
    return inflateRawSync(data, { maxOutputLength: size || 1 });
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const out = new Uint8Array(size);
  let pos = 0;
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      out.set(value, pos);
      pos += value.length;
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (pos !== size) throw new RangeError();
  return out;
}

export async function readZipEntries(bytes, collectionsOnly = false) {
  const zip = view(bytes);
  const u16 = i => zip.getUint16(i, true);
  const u32 = i => zip.getUint32(i, true);
  const invalid = 'El ZIP de Anki está incompleto o dañado.';
  const entries = new Map();
  try {
    let end = bytes.length - 22;
    while (end >= Math.max(0, bytes.length - 65557) &&
      (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
    if (end < Math.max(0, bytes.length - 65557)) throw new Error(invalid);
    let pos = u32(end + 16);
    let total = 0;
    for (let i = 0; i < u16(end + 10); i++) {
      if (u32(pos) !== 0x02014b50) throw new Error(invalid);
      const method = u16(pos + 10);
      const crc = u32(pos + 16);
      const packed = u32(pos + 20);
      const size = u32(pos + 24);
      const local = u32(pos + 42);
      const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + u16(pos + 28)));
      pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32);
      if (pos > end) throw new Error(invalid);
      if (collectionsOnly && name === 'collection.anki21b') throw new Error(modern);
      if (collectionsOnly && !['collection.anki21','collection.anki2'].includes(name)) continue;
      if (u32(local) !== 0x04034b50 || entries.has(name)) throw new Error(invalid);
      const start = local + 30 + u16(local + 26) + u16(local + 28);
      if (start + packed > u32(end + 16)) throw new Error(invalid);
      if ((total += size) > limit) throw new Error('El contenido del ZIP supera los 128 MiB.');
      const data = bytes.subarray(start, start + packed);
      if (method === 93) throw new Error(modern);
      if (method !== 0 && method !== 8) throw new Error('Compresión ZIP incompatible.');
      const plain = method ? await inflate(data, size) : data;
      if (plain.length !== size || checksum(plain) !== crc) throw new Error(invalid);
      entries.set(name, plain);
    }
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError || error.code) throw new Error(invalid);
    throw error;
  }
  return entries;
}

export async function parseApkg(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const zstd = data => data.length >= 4 && view(data).getUint32(0) === 0x28b52ffd;
  if (zstd(bytes)) throw new Error(modern);
  const files = await readZipEntries(bytes, true);
  const format = files.has('collection.anki21') ? 'collection.anki21' : 'collection.anki2';
  const data = files.get(format);
  if (!data) throw new Error('Falta la colección de Anki en el ZIP.');
  if (zstd(data)) throw new Error(modern);
  const tables = readSqliteTables(data, ['col', 'notes', 'cards']);
  function objects(name) {
    const table = tables[name];
    if (!table) throw new Error('Falta la tabla de Anki ' + name + '.');
    return table.rows.map(row => Object.fromEntries(table.columns.map((key,i) => [key,row[i]])));
  }
  const [col] = objects('col');
  if (!col) throw new Error('La colección de Anki está vacía.');
  const warnings = [];
  function json(value) {
    try { return JSON.parse(value || '{}') || {}; }
    catch {
      if (!warnings.length) warnings.push('Hay datos de Anki que no se pudieron interpretar.');
      return {};
    }
  }
  const cards = objects('cards');
  for (const card of cards) card.data = json(card.data);
  return { decks: json(col.decks), models: json(col.models), notes: objects('notes'),
    cards, colCrt: col.crt, format, warnings };
}
