import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectRandomCategory,
  getNormalizedPopularityScore,
  passesRandomPopularityFilter,
  isCleanPopularTrack,
  isImpostorOrSelfTitledTrack,
} from '../src/services/musicApi.js';
import { storageService } from '../src/services/storageService.js';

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

test('Impostor, Self-Titled, Cover-Farm Rejection & Throwback 2016-2018 Catalog Tests', () => {
  // Reject songs titled after famous artists sung by unknown people
  const fakeBruno = { title: 'Bruno Mars', artist: 'Lil Nobody', duration: 195, videoId: 'abc12345678' };
  const fakeTaylor = { title: 'Taylor Swift', artist: 'Random Kid', duration: 200, audioUrl: 'https://example.com/a.m4a' };
  const fakeSheila = { title: 'Sheila On 7', artist: 'Band Aneh', duration: 210 };
  assert.equal(isImpostorOrSelfTitledTrack(fakeBruno), true);
  assert.equal(isCleanPopularTrack(fakeBruno), false);
  assert.equal(passesRandomPopularityFilter(fakeBruno, 'INTL'), false);
  assert.equal(isImpostorOrSelfTitledTrack(fakeTaylor), true);
  assert.equal(isCleanPopularTrack(fakeTaylor), false);
  assert.equal(isImpostorOrSelfTitledTrack(fakeSheila), true);
  assert.equal(isCleanPopularTrack(fakeSheila), false);

  // Reject self-titled weird artist songs
  const selfTitled = { title: 'Artis Aneh XYZ', artist: 'Artis Aneh XYZ', duration: 200, videoId: 'xyz12345678' };
  assert.equal(isImpostorOrSelfTitledTrack(selfTitled), true);
  assert.equal(isCleanPopularTrack(selfTitled), false);
  assert.equal(passesRandomPopularityFilter(selfTitled, 'INTL'), false);

  // Reject Kidz Bop / cover-farm tracks
  const kidzBop = { title: 'FRIENDS', artist: 'KIDZ BOP Kids', duration: 174 };
  assert.equal(isCleanPopularTrack(kidzBop), false);
  assert.equal(passesRandomPopularityFilter(kidzBop, 'INTL'), false);

  // Reject unknown bedroom uploaders even when videoId is present
  const unknownUploader = { title: 'Random Song', artist: 'Unknown Bedroom Uploader', duration: 200, videoId: 'vid12345678' };
  assert.equal(passesRandomPopularityFilter(unknownUploader, 'INTL'), false);
  assert.equal(passesRandomPopularityFilter(unknownUploader, 'ID'), false);

  // Accept real 2016-2018 Gen Z hits (including safe dictionary titles like Paris, FRIENDS, Monokrom)
  const verifiedHitsIntl = [
    { title: 'Closer (feat. Halsey)', artist: 'The Chainsmokers', duration: 246 },
    { title: "That's What I Like", artist: 'Bruno Mars', duration: 207 },
    { title: 'December', artist: 'Neck Deep', duration: 219 },
    { title: 'Paris', artist: 'The Chainsmokers', duration: 222 },
    { title: 'FRIENDS', artist: 'Marshmello, Anne-Marie', duration: 202 },
  ];
  for (const hit of verifiedHitsIntl) {
    assert.equal(isCleanPopularTrack(hit), true, `${hit.title} must be clean`);
    assert.equal(passesRandomPopularityFilter(hit, 'INTL'), true, `${hit.title} must pass INTL popularity filter`);
  }
  const monokrom = { title: 'Monokrom', artist: 'Tulus', duration: 215 };
  assert.equal(isCleanPopularTrack(monokrom), true);
  assert.equal(passesRandomPopularityFilter(monokrom, 'ID'), true);

  // Ensure public playlist 'Throwback 2016 - 2018' is always present even for returning visitors with existing localStorage
  const store = new Map();
  store.set('mcmusic_playlists_v2', JSON.stringify([
    { id: 'pl-favorites', name: 'Liked Songs', tracks: [] },
    { id: 'pl-custom-1', name: 'My Existing Playlist', tracks: [] },
  ]));
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };

  const playlists = storageService.getPlaylists();
  const throwback = playlists.find((p) => p.id === 'pl-throwback-2016-2018');
  assert.ok(throwback, 'Public playlist Throwback 2016 - 2018 must always be exposed');
  assert.equal(throwback.name, 'Throwback 2016 - 2018');
  assert.equal(throwback.isPublicFeatured, true);
  assert.ok(throwback.tracks.length >= 135, `Expected >= 135 tracks, got ${throwback.tracks.length}`);

  const seenIds = new Set();
  const nonWesternForbidden = ['tulus', 'raisa', 'virgoun', 'payung teduh', 'blackpink', 'ikon', 'armada', 'anji'];
  for (const t of throwback.tracks) {
    assert.ok(!seenIds.has(t.id), `Duplicate track id found: ${t.id}`);
    seenIds.add(t.id);
    assert.equal(detectRandomCategory(t), 'INTL', `Track ${t.title} by ${t.artist} must be INTL`);
    assert.equal(isCleanPopularTrack(t), true, `Track ${t.title} by ${t.artist} must pass isCleanPopularTrack`);
    assert.equal(passesRandomPopularityFilter(t, 'INTL'), true, `Track ${t.title} by ${t.artist} must pass INTL filter`);
    const artistLower = (t.artist || '').toLowerCase();
    for (const forbidden of nonWesternForbidden) {
      assert.equal(artistLower.includes(forbidden), false, `Found non-Western artist ${t.artist} inside Throwback 2016 - 2018`);
    }
  }
});
