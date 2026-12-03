import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const { storageService } = await import('../src/services/storageService.js');

test('McTify Wrapped Stats Aggregation Tests', () => {
  localStorage.clear();

  const weekndSong = { id: 'yt-hk', title: 'Hong Kong', artist: 'The Weeknd', duration: 217, artwork: 'https://example.com/hk.jpg' };
  const brunoSong = { id: 'yt-loh', title: 'Locked out of Heaven', artist: 'Bruno Mars', duration: 233, artwork: 'https://example.com/bm.jpg' };

  storageService.addToHistory(weekndSong);
  storageService.addToHistory(weekndSong);
  storageService.addToHistory(brunoSong);
  storageService.recordListeningSeconds(weekndSong, 300);
  storageService.recordListeningSeconds(brunoSong, 900); // More seconds, fewer plays -> plays still wins!

  const stats = storageService.getWrappedStats(new Date().getFullYear());
  assert.equal(stats.hasRealData, true);
  assert.ok(stats.totalMinutes >= 7);
  assert.equal(stats.topSongs[0].title, 'Hong Kong');
  assert.equal(stats.topArtists[0].name, 'The Weeknd');
  assert.equal(stats.topArtists[0].topSong.title, 'Hong Kong');
  assert.equal(stats.uniqueArtistsCount, 2);
  assert.ok(stats.topGenres.length >= 1);
  assert.equal(stats.musicEvolution.length, 3);
  assert.ok(stats.listeningAge >= 18);
  assert.ok(stats.soundTown?.city);
});
