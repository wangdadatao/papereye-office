#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEBUG_PORT = Number(process.env.PAPEREYE_CDP_PORT || 9224);
const FIXTURE_PORT = Number(process.env.PAPEREYE_FIXTURE_PORT || 19002);
const DEBUG = `http://127.0.0.1:${DEBUG_PORT}`;
const PAGE_URL = `http://127.0.0.1:${FIXTURE_PORT}/`;
const here = path.dirname(fileURLToPath(import.meta.url));
const runtimeDir = path.join(here, '.runtime');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function jsonFetch(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return response.json();
}

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
    else waiter.resolve(message.result);
  });

  const send = (method, params = {}) => {
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  };

  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result.value;
  };

  await send('Runtime.enable');
  return { target, ws, send, evaluate };
}

async function waitFor(label, fn, timeoutMs = 90000, intervalMs = 200) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await fn();
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await delay(intervalMs);
  }
  throw new Error(`Timeout waiting for ${label}; last=${JSON.stringify(last)}`);
}

await fs.mkdir(runtimeDir, { recursive: true });
const pageTarget = await jsonFetch(`${DEBUG}/json/new?${encodeURIComponent(PAGE_URL)}`, { method: 'PUT' });
const parent = await connect(pageTarget);
await parent.send('Page.enable');

const parentReady = await waitFor('document ready', async () => {
  const value = await parent.evaluate(`({
    readyCount: window.__readyCount || 0,
    hasNavigationApi: window.__hasNavigationApi === true,
    errors: window.__errors || [],
    iframeSrc: window.__iframeSrcAtReady || ''
  })`);
  return value.readyCount > 0 ? value : null;
});
assert.equal(parentReady.hasNavigationApi, true, 'custom host navigation API is unavailable');
assert.deepEqual(parentReady.errors, []);

const iframeTarget = await waitFor('ONLYOFFICE spreadsheet iframe target', async () => {
  const targets = await jsonFetch(`${DEBUG}/json/list`);
  return targets.find((item) =>
    item.type === 'iframe' &&
    item.parentId === pageTarget.id &&
    item.url.includes('/spreadsheeteditor/')) || null;
});
const editor = await connect(iframeTarget);
await waitFor('Asc.editor', async () => editor.evaluate(
  `typeof Asc !== 'undefined' && !!Asc.editor && typeof Asc.editor.asc_findCell === 'function'`,
));

const editorState = () => editor.evaluate(`(() => ({
  sheetIndex: Asc.editor.asc_getActiveWorksheetIndex(),
  activeRange: Asc.editor.asc_getActiveRangeStr(undefined, false, true, false),
  activeCell: Asc.editor.asc_getActiveRangeStr(undefined, true, true, false),
  href: location.href
}))()`);
const initial = await editorState();

async function navigate(reference, expectedSheetIndex, expectedRange) {
  const started = performance.now();
  const commandResult = await parent.evaluate(`window.__navigate(${JSON.stringify(reference)})`);
  const state = await waitFor(reference, async () => {
    const current = await editorState();
    return current.sheetIndex === expectedSheetIndex && current.activeRange === expectedRange ? current : null;
  }, 15000, 25);
  return {
    reference,
    durationMs: Math.round((performance.now() - started) * 10) / 10,
    commandResult,
    state,
  };
}

const navigations = [
  await navigate("'Second Sheet'!C7", 1, 'C7'),
  await navigate("'Sheet1'!D9:F10", 0, 'D9:F10'),
  await navigate("'Second Sheet'!B3:D4", 1, 'B3:D4'),
];

const parentAfter = await parent.evaluate(`({
  readyCount: window.__readyCount,
  iframeSame: window.__iframeRef === document.querySelector('iframe[name="frameEditor"]'),
  iframeSrcSame: window.__iframeSrcAtReady === document.querySelector('iframe[name="frameEditor"]')?.src,
  errors: window.__errors || []
})`);
const targetsAfter = await jsonFetch(`${DEBUG}/json/list`);
const iframeAfter = targetsAfter.find((item) =>
  item.type === 'iframe' &&
  item.parentId === pageTarget.id &&
  item.url.includes('/spreadsheeteditor/'));

const noReloadEvidence = {
  parentReadyCountStayedOne: parentAfter.readyCount === 1,
  iframeDomNodeStayedSame: parentAfter.iframeSame,
  iframeSrcStayedSame: parentAfter.iframeSrcSame,
  iframeTargetIdStayedSame: iframeAfter?.id === iframeTarget.id,
  iframeWebSocketStayedOpen: editor.ws.readyState === WebSocket.OPEN,
};
for (const [name, passed] of Object.entries(noReloadEvidence)) {
  assert.equal(passed, true, `${name} failed`);
}
assert.deepEqual(parentAfter.errors, []);

const screenshot = await parent.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
const screenshotPath = path.join(runtimeDir, 'navigation-final.png');
await fs.writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));

const result = {
  parentReady,
  initial,
  navigations,
  noReloadEvidence,
  finalState: await editorState(),
  errors: parentAfter.errors,
  screenshot: screenshotPath,
};
const resultPath = path.join(runtimeDir, 'result.json');
await fs.writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));

await parent.send('Page.close');
parent.ws.close();
editor.ws.close();
