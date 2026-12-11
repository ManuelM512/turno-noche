// Daily reminder as an iCalendar (.ics) file, generated on the device: no server, no account.
// Pure functions. Times are "floating" (no zone, no Z): the calendar app shows 21:30 wherever the player is.

const CRLF = '\r\n';
const p2 = (n) => String(n).padStart(2, '0');

/** Escape a TEXT value (RFC 5545 3.3.11): backslash, semicolon, comma, newline. */
export function escapeText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold a content line at 75 octets (UTF-8), continuation lines start with one space. */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) { out.push(cur); cur = ''; bytes = 0; limit = 74; }
    cur += ch;
    bytes += n;
  }
  if (cur) out.push(cur);
  return out.join(CRLF + ' ');
}

/** 'YYYYMMDDTHHMMSS' from local date parts. */
export function floating(d) {
  return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}T${p2(d.getHours())}${p2(d.getMinutes())}00`;
}
/** 'YYYYMMDDTHHMMSSZ' (UTC) for DTSTAMP. */
export function utcStamp(d) {
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z`;
}

/** '21:30' -> { hour, minute } (falls back to 21:30 when it is not a valid time). */
export function parseTime(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return { hour: 21, minute: 30 };
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return { hour: 21, minute: 30 };
  return { hour, minute };
}

/**
 * Build the calendar text. opts: { hour=21, minute=30, url, now=new Date(), minutes=5,
 *   title='Turno Noche · ヨルマート', description }
 * The first occurrence is today if that time has not passed yet, otherwise tomorrow; then every day.
 */
export function buildIcs(opts = {}) {
  const { hour, minute } = parseTime(`${opts.hour ?? 21}:${p2(opts.minute ?? 30)}`);
  const now = opts.now instanceof Date ? opts.now : new Date();
  const minutes = Math.max(1, Math.round(opts.minutes || 5));
  const title = opts.title || 'Turno Noche · ヨルマート';
  const url = opts.url || '';
  const description = opts.description || `Tu turno en ヨルマート te espera${url ? ': ' + url : '.'}`;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0);
  if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 1);
  const end = new Date(start.getTime() + minutes * 60000);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Turno Noche//ヨルマート//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:turno-noche-${p2(hour)}${p2(minute)}@konbini`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${floating(start)}`,
    `DTEND:${floating(end)}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** A data: URL for an <a download> link. */
export const icsHref = (text) => 'data:text/calendar;charset=utf-8,' + encodeURIComponent(text);
