import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../src/lib/admin-analytics.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
});
const moduleRecord = { exports: {} };
new Function('require', 'module', 'exports', outputText)(require, moduleRecord, moduleRecord.exports);
const analytics = moduleRecord.exports;

test('login events and unique users are counted separately per selected period', () => {
  const now = new Date('2025-06-15T12:00:00.000Z');
  const window = analytics.loginWindow('daily', now);
  const rows = [
    { userId: 'user-a', createdAt: new Date('2025-06-15T01:00:00.000Z') },
    { userId: 'user-a', createdAt: new Date('2025-06-15T02:00:00.000Z') },
    { userId: 'user-b', createdAt: new Date('2025-05-01T02:00:00.000Z') },
    { userId: null, createdAt: new Date('2025-05-01T03:00:00.000Z') },
    { userId: 'user-a', createdAt: new Date('2025-04-01T03:00:00.000Z') },
  ];
  const result = analytics.loginSeries('daily', rows, window.start, window.end, window.previousStart);

  assert.equal(result.buckets.length, 30);
  assert.equal(result.currentEvents, 2);
  assert.equal(result.uniqueUsers, 1);
  assert.equal(result.previousEvents, 2);
  assert.equal(result.previousUniqueUsers, 1);
  assert.equal(result.buckets.at(-1).count, 2);
});

test('weekly and monthly windows use calendar-aligned buckets', () => {
  const now = new Date('2025-06-18T18:00:00.000Z');
  const weekly = analytics.loginWindow('weekly', now);
  const monthly = analytics.loginWindow('monthly', now);
  assert.equal(weekly.start.toISOString(), '2025-03-31T00:00:00.000Z');
  assert.equal(weekly.end.toISOString(), '2025-06-23T00:00:00.000Z');
  assert.equal(monthly.start.toISOString(), '2024-07-01T00:00:00.000Z');
  assert.equal(monthly.end.toISOString(), '2025-07-01T00:00:00.000Z');
});

test('7, 30 and 90 day windows contain daily login events and distinct-user counts', () => {
  const now = new Date('2025-06-15T12:00:00.000Z');
  for (const [range, days] of [['7d', 7], ['30d', 30], ['90d', 90]]) {
    const window = analytics.loginWindow(range, now);
    assert.equal((window.end - window.start) / (24 * 60 * 60 * 1000), days);
    assert.equal((window.start - window.previousStart) / (24 * 60 * 60 * 1000), days);
    const rows = [
      { userId: 'user-a', createdAt: new Date('2025-06-15T01:00:00.000Z') },
      { userId: 'user-a', createdAt: new Date('2025-06-15T02:00:00.000Z') },
    ];
    const result = analytics.loginSeries(range, rows, window.start, window.end, window.previousStart);
    assert.equal(result.buckets.length, days);
    assert.equal(result.buckets.at(-1).count, 2);
    assert.equal(result.buckets.at(-1).uniqueUsers, 1);
  }
});

test('subtitle category mapping keeps Drama separate from TV Series', () => {
  assert.equal(analytics.subtitleCategory({ category: 'Dramas', type: 'TV' }), 'Drama');
  assert.equal(analytics.subtitleCategory({ category: 'Series', type: 'Drama' }), 'TV Series');
  assert.equal(analytics.subtitleCategory({ category: null, type: 'Drama' }), 'Drama');
  assert.equal(analytics.subtitleCategory({ category: null, type: 'TV' }), 'TV Series');
  assert.equal(analytics.subtitleCategory({ category: null, type: 'Movie' }), 'Movie');
  assert.equal(analytics.subtitleCategory({ category: null, type: 'OVA' }), 'Anime');
});
