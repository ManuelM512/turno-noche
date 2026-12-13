// Minimal Chrome DevTools Protocol driver for headless Edge. No dependencies (Node 22+: global WebSocket, fetch).
// The browser runs with its own throw-away profile, so the owner's real save is never in reach.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ port = 9333, profile, width = 390, height = 844, scale = 2, mobile = true, args = [] } = {}) {
  mkdirSync(profile, { recursive: true });
  const proc = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio',
    '--force-color-profile=srgb', '--disable-features=Translate,msEdgeTranslate', `--window-size=${width},${height}`, ...args, 'about:blank',
  ], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(250);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch (e) { /* not up yet */ }
  }
  if (!target) { proc.kill(); throw new Error('browser did not start'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else if (m.method && listeners.has(m.method)) listeners.get(m.method)(m.params);
  };
  const listeners = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: false });

  const page = {
    send,
    on(method, fn) { listeners.set(method, fn); },
    async goto(url, waitMs = 600) { await send('Page.navigate', { url }); await sleep(waitMs); },
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
      return r.result.value;
    },
    async until(expression, ms = 8000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { try { const v = await page.eval(expression); if (v) return v; } catch (e) { /* page still loading */ } await sleep(120); }
      throw new Error('timeout waiting for: ' + expression.slice(0, 120));
    },
    async shot(file, { format = 'png', quality, clip } = {}) {
      const r = await send('Page.captureScreenshot', { format, ...(quality ? { quality } : {}), ...(clip ? { clip: { ...clip, scale: 1 } } : {}), captureBeyondViewport: false });
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.from(r.data, 'base64'));
      return file;
    },
    async key(key, code = key) {
      const base = { key, code, windowsVirtualKeyCode: key === 'Enter' ? 13 : key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0, ...(key.length === 1 ? { text: key } : key === 'Enter' ? { text: '\r' } : {}) };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    },
    async type(text, delay = 40) { for (const ch of text) { await send('Input.insertText', { text: ch }); await sleep(delay); } },
    async click(x, y) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    },
    async close() { try { await Promise.race([send('Browser.close'), sleep(1500)]); } catch (e) { /* already gone */ } await sleep(300); try { proc.kill(); } catch (e) { /* gone */ } },
  };
  return page;
}
