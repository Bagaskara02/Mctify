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

  // General Indonesian tracks (pop, band, genre metadata, and general Bahasa Indonesia titles)
  assert.equal(detectRandomCategory({ artist: 'Sheila On 7', title: 'Dan' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Raisa', title: 'Kali Kedua' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'NOAH', title: 'Separuh Aku' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Raim Laode', title: 'Komang' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Feby Putri', title: 'Runtuh' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Artis Viral', title: 'Garam & Madu' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Penyanyi Lokal', title: 'Menunggu Kamu Pulang' }), 'ID');
  assert.equal(detectRandomCategory({ artist: 'Unknown Artist', title: 'Song Title', genre: 'Indonesian Pop' }), 'ID');

  // General International tracks
  assert.equal(detectRandomCategory({ artist: 'Coldplay', title: 'Yellow' }), 'INTL');
  assert.equal(detectRandomCategory({ artist: 'Adele', title: 'Easy On Me' }), 'INTL');
  assert.equal(detectRandomCategory({ artist: 'Dua Lipa', title: 'Levitating' }), 'INTL');

  // Popularity threshold enforcement (>= 40 for ID, >= 50 for INTL)
  assert.equal(getNormalizedPopularityScore({ title: 'Obscure', artist: 'Random Nobody', popularity: 18 }), 18);
  assert.equal(passesRandomPopularityFilter({ title: 'Obscure', artist: 'Random Nobody', duration: 200, popularity: 18 }, 'INTL'), false);
  assert.equal(passesRandomPopularityFilter({ title: 'Mid Track', artist: 'Someone', duration: 200, popularity: 45 }, 'INTL'), false);
  assert.equal(passesRandomPopularityFilter({ title: 'Hit Track', artist: 'Someone', duration: 200, popularity: 55 }, 'INTL'), true);
  assert.equal(passesRandomPopularityFilter({ title: 'Indo Hit', artist: 'Tulus', duration: 200, popularity: 42 }, 'ID'), true);
  assert.equal(passesRandomPopularityFilter({ title: 'Obscure Indo', artist: 'Nobody', duration: 200, popularity: 25 }, 'ID'), false);
});
