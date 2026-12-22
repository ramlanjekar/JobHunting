import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { ROOT } from '../src/lib/store.mjs';
import { patchYaml } from '../dashboard/lib/configs.mjs';

const FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jh-cfg-')), 'search.yml');
const TEXT = `title:
  positive: [PHP]   # one line
  drop:
    # Hardware
    - Mechanical
    - "word:Optical"
    # Mobile
    - Android
location:
  any: true
`;
const save = (value) => {
  fs.writeFileSync(FILE, TEXT);
  patchYaml(path.relative(ROOT, FILE), [{ path: ['title', 'drop'], value }]);
  const text = fs.readFileSync(FILE, 'utf8');
  return { text, doc: YAML.parse(text) };
};

test('a grouped list keeps its comments when words are added or taken out', () => {
  const add = save(['Mechanical', 'word:Optical', 'Android', 'Foo: bar']);
  assert.deepEqual(add.doc.title.drop, ['Mechanical', 'word:Optical', 'Android', 'Foo: bar']);
  assert.match(add.text, /# Hardware\n {4}- Mechanical[\s\S]*# Mobile\n/);
  const cut = save(['word:Optical']);
  assert.deepEqual(cut.doc.title.drop, ['word:Optical']);
  assert.match(cut.text, /# Hardware[\s\S]*# Mobile/);
  assert.deepEqual(save(['New']).doc.title.drop, ['New']);
});

test('an emptied grouped list leaves the rest of the file intact', () => {
  const { doc } = save([]);
  assert.deepEqual(doc, { title: { positive: ['PHP'], drop: [] }, location: { any: true } });
});
