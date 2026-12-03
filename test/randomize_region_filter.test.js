import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectRandomCategory,
  getNormalizedPopularityScore,
  passesRandomPopularityFilter,
} from '../src/services/musicApi.js';

test('Randomize Region Detection (ID vs INTL) & Popularity Filter Tests', () => {
  // Default to ID when nothing is playing
  assert.equal(detectRandomCategory(null), 'ID');

  // Indonesian songs (classic, modern viral, and title-word detected)
  assert.equal(detectRandomCategory({ artist: 'Tenxi', title: 'Puting Beliung' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Tulus', title: 'Hati-Hati di Jalan' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Bernadya', title: 'Satu Bulan' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Artis Lokal Baru', title: 'Cinta Untukmu Selalu' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Unknown', title: 'Track', genre: 'Indonesian Pop' }), 'ID');

  // International songs
  assert.equal(detectRandomCategory({ artist: 'The Weeknd', title: 'Blinding Lights' }), 'INTL');
  assert.equal(detectRandomCategory({ artist: 'Justin Bieber', title: 'Daisies' }), 'INTL');
  assert.equal(detectRandomCategory({ artist: 'Cheat Codes', title: 'No Promises (feat. Demi Lovato)' }), 'INTL');

  // Popularity threshold enforcement (>= 40 for ID, >= 50 for INTL)
  assert.equal(getNormalizedPopularityScore({ title: 'Obscure', artist: 'Random Nobody', popularity: 18 }), 18);
  assert.equal(passesRandomPopularityFilter({ title: 'Obscure', artist: 'Random Nobody', duration: 200, popularity: 18 }, 'INTL'), false);
  assert.equal(passesRandomPopularityFilter({ title: 'Mid Track', artist: 'Someone', duration: 200, popularity: 45 }, 'INTL'), false);
  assert.equal(passesRandomPopularityFilter({ title: 'Hit Track', artist: 'Someone', duration: 200, popularity: 55 }, 'INTL'), true);
  assert.equal(passesRandomPopularityFilter({ title: 'Indo Hit', artist: 'Tulus', duration: 200, popularity: 42 }, 'ID'), true);
  assert.equal(passesRandomPopularityFilter({ title: 'Obscure Indo', artist: 'Nobody', duration: 200, popularity: 25 }, 'ID'), false);
});
