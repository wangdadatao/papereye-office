#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const api = read('apps/api/documents/api.js');
const main = read('apps/spreadsheeteditor/main/app/controller/Main.js');
const dockerPatch = read('papereye/docker/apply_navigation_patch.py');
const dockerfile = read('papereye/Dockerfile');

for (const source of [api, dockerPatch]) {
  assert.match(source, /navigateToSpreadsheetRange/);
  assert.match(source, /papereye:navigateToRange/);
  assert.match(source, /reference\.length > 255|reference\.length <= 255/);
}

assert.equal(api.includes(String.raw`[\u0000-\u001f\u007f]`), true);
assert.equal(main.includes(String.raw`[\u0000-\u001f\u007f]`), true);
assert.equal(dockerPatch.includes(String.raw`[\\u0000-\\u001f\\u007f]`), true);

for (const source of [main, dockerPatch]) {
  assert.match(source, /case 'papereye:navigateToRange':/);
  assert.match(source, /this\.api\.asc_findCell\(reference\)/);
}

assert.match(api, /navigateToSpreadsheetRange: _navigateToSpreadsheetRange/);
assert.match(dockerfile, /onlyoffice\/documentserver:9\.4\.0/);
assert.match(dockerfile, /apply_navigation_patch\.py/);
assert.doesNotMatch(api, /advancedApi.*=.*true/);
assert.doesNotMatch(main, /advancedApi.*=.*true/);

console.log('PaperEye Office source verification passed');
