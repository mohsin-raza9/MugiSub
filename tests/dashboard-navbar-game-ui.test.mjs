import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const nav = readFileSync(new URL('../src/components/public/PublicSiteShell.tsx', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/components/public/AnimeCharacterPuzzleChallenge.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/components/public/AnimeCharacterPuzzleChallenge.module.css', import.meta.url), 'utf8');

test('authenticated profile icon navigates to dashboard and sign-out icon retains existing handler', () => {
  assert.match(nav, /href="\/profile" aria-label="Open profile dashboard" title="Open profile dashboard"><svg viewBox="0 0 24 24"/);
  assert.match(nav, /className="ms-auth-logout"[\s\S]*?onClick=\{\(\) => void signOut\(\)\}[\s\S]*?aria-label="Sign out" title=\{/);
  assert.match(nav, /import \{[^}]*\bLogOut\b/);
  assert.doesNotMatch(nav, /Browse subtitles/);
});

test('quiz, challenge and victory main headings use h2 without changing their ids or copy', () => {
  assert.match(game, /<h2 id="anime-game-title">\{showQuiz \? 'Who is your favourite anime character\?' : phase === 'won' \? 'Challenge complete\.' : 'Challenge received\.'\}<\/h2>/);
  assert.match(game, /<h2 id="anime-game-title">\{selectedCharacter\.name\} Challenge<\/h2>/);
  assert.doesNotMatch(game, /<h1\b/);
});

test('quiz section is slightly shorter and the artwork crop stays top anchored', () => {
  assert.match(css, /\.section\[data-game-stage='quiz'\] \{ padding-block: clamp\(18px, 3vw, 36px\); \}/);
  assert.match(css, /aspect-ratio: 1\.6 \/ 1/);
  assert.match(css, /\.artwork img \{ object-fit: cover; object-position: center top; \}/);
  assert.match(css, /@media \(max-width: 470px\)/);
});
