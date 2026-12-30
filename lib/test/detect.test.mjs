import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectDirection } from '../index.js';
import { buildGlobal } from '../scripts/build.mjs';

const cases = [
  ['مرحبا بك', 'rtl', 'Arabic'],
  ['Hello world', 'ltr', 'English'],
  ['شرح React و TypeScript for web developers today', 'rtl', 'opens in Arabic, mostly English'],
  ['Python هي لغة برمجة قوية', 'rtl', 'opens in English, mostly Arabic'],
  ['Mixpanel مقارنة بـ Google Analytics (GA4)', 'rtl', 'Arabic heading full of product names'],
  ['The word سلام means peace in Arabic', 'ltr', 'English sentence with one Arabic word'],
  ['1. مرحبا', 'rtl', 'a number before Arabic'],
  ['(API) مرحبا بكم جميعا', 'rtl', 'punctuation before English'],
  ['این یک متن فارسی است', 'rtl', 'Persian'],
  ['یہ اردو ہے', 'rtl', 'Urdu'],
  ['123 – 45%', null, 'no letters'],
  ['', null, 'empty'],
  [null, null, 'null']
];

for (const [text, expected, name] of cases) {
  test(`detectDirection: ${name}`, () => assert.equal(detectDirection(text), expected));
}

test('detectDirection: threshold is adjustable', () => {
  const text = 'one two three كلمة';
  assert.equal(detectDirection(text), 'rtl');
  assert.equal(detectDirection(text, { threshold: 0.5 }), 'ltr');
});

test('nasaq-rtl.global.js is up to date with index.js', () => {
  const built = readFileSync(new URL('../nasaq-rtl.global.js', import.meta.url), 'utf8');
  assert.equal(built.replace(/\r\n/g, '\n'), buildGlobal(), 'run: npm run build');
});
