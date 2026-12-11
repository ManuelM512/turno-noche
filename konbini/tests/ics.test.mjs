import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, escapeText, foldLine, parseTime, icsHref } from '../js/core/ics.js';

const NOW = new Date(2026, 11, 11, 20, 0, 0); // local 20:00

test('ics: a valid calendar with one daily event, CRLF line endings', () => {
  const s = buildIcs({ hour: 21, minute: 30, url: 'http://localhost:8140/', now: NOW });
  assert.ok(s.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(s.endsWith('END:VCALENDAR\r\n'));
  assert.equal(s.split('\r\n').length - 1, s.split('\n').length - 1, 'every LF is part of a CRLF');
  assert.equal((s.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.equal((s.match(/END:VEVENT/g) || []).length, 1);
  assert.ok(s.includes('VERSION:2.0\r\n'));
  assert.ok(s.includes('RRULE:FREQ=DAILY\r\n'));
  assert.ok(s.replace(/\r\n /g, '').includes('DESCRIPTION:Tu turno en ヨルマート te espera: http://localhost:8140/\r\n'));
  assert.ok(s.includes('UID:'));
});

test('ics: floating local time (no Z, no TZID), 5 minutes, starts today when still ahead', () => {
  const s = buildIcs({ hour: 21, minute: 30, now: NOW });
  assert.ok(s.includes('DTSTART:20261211T213000\r\n'));
  assert.ok(s.includes('DTEND:20261211T213500\r\n'));
  assert.ok(!/DTSTART[^\r]*Z/.test(s) && !s.includes('TZID'));
  assert.ok(/DTSTAMP:\d{8}T\d{6}Z\r\n/.test(s));
});

test('ics: starts tomorrow when the hour already passed, and crosses midnight correctly', () => {
  const late = new Date(2026, 11, 31, 22, 0, 0);
  const s = buildIcs({ hour: 21, minute: 30, now: late });
  assert.ok(s.includes('DTSTART:20270101T213000\r\n'));
  const s2 = buildIcs({ hour: 23, minute: 58, now: new Date(2026, 0, 5, 8, 0) });
  assert.ok(s2.includes('DTSTART:20260105T235800\r\n'));
  assert.ok(s2.includes('DTEND:20260106T000300\r\n'));
});

test('ics: text is escaped and long lines are folded at 75 octets', () => {
  assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\;c\\\\d\\ne');
  const s = buildIcs({ now: NOW, description: 'x'.repeat(200) + ', fin' });
  for (const line of s.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const unfolded = s.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('x'.repeat(200) + '\\, fin'));
  const jp = foldLine('SUMMARY:' + 'ヨ'.repeat(40));
  for (const line of jp.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75);
  assert.equal(jp.replace(/\r\n /g, ''), 'SUMMARY:' + 'ヨ'.repeat(40));
});

test('ics: parseTime and data href', () => {
  assert.deepEqual(parseTime('07:05'), { hour: 7, minute: 5 });
  assert.deepEqual(parseTime('25:00'), { hour: 21, minute: 30 });
  assert.deepEqual(parseTime(''), { hour: 21, minute: 30 });
  assert.ok(icsHref('A\r\nB').startsWith('data:text/calendar;charset=utf-8,A%0D%0AB'));
});
