import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mcmusic_flutter/models/audio_quality.dart';
import 'package:mcmusic_flutter/models/playlist.dart';
import 'package:mcmusic_flutter/models/track.dart';
import 'package:mcmusic_flutter/services/curated_catalog.dart';
import 'package:mcmusic_flutter/services/music_api_service.dart';
import 'package:mcmusic_flutter/services/storage_service.dart';

class _DirectHttpOverrides extends HttpOverrides {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Throwback 2016-2018 Catalog & Anti-Impostor Filters', () {
    test('CuratedCatalog exposes 135+ verified Western 2016-2018 hits cleanly', () {
      final tracks = CuratedCatalog.throwback2016To2018Tracks;
      expect(tracks.length, greaterThanOrEqualTo(135));

      final seenIds = <String>{};
      const nonWesternForbidden = [
        'tulus',
        'raisa',
        'virgoun',
        'payung teduh',
        'blackpink',
        'ikon',
        'armada',
        'anji',
      ];

      for (final t in tracks) {
        expect(seenIds.add(t.id), isTrue, reason: 'Duplicate ID found: ${t.id}');
        expect(MusicApiService.detectRandomCategory(t), 'INTL',
            reason: '${t.title} by ${t.artist} must be INTL');
        expect(MusicApiService.isCleanPopularTrack(t), isTrue,
            reason: '${t.title} by ${t.artist} must pass isCleanPopularTrack');
        expect(MusicApiService.passesRandomPopularityFilter(t, category: 'INTL'), isTrue,
            reason: '${t.title} by ${t.artist} must pass INTL popularity filter');

        final artistLower = t.artist.toLowerCase();
        for (final forbidden in nonWesternForbidden) {
          expect(artistLower.contains(forbidden), isFalse,
              reason: 'Found non-Western artist ${t.artist} inside Throwback 2016-2018');
        }
      }
    });

    test('Rejects impostor artist-titled songs, self-titled tracks, and Kidz Bop covers while accepting Alessia Cara', () {
      expect(MusicApiService.isImpostorOrSelfTitledTrack('Bruno Mars', 'Lil Nobody'), isTrue);
      expect(MusicApiService.isImpostorOrSelfTitledTrack('Taylor Swift', 'Random Kid'), isTrue);
      expect(MusicApiService.isImpostorOrSelfTitledTrack('Sheila On 7', 'Band Aneh'), isTrue);
      expect(MusicApiService.isImpostorOrSelfTitledTrack('Artis Aneh XYZ', 'Artis Aneh XYZ'), isTrue);

      final fakeTrack = Track(
        id: 'fake-1',
        title: 'Bruno Mars',
        artist: 'Lil Nobody',
        artwork: 'https://example.com/a.jpg',
        duration: 195,
        videoId: 'abc12345678',
      );
      expect(MusicApiService.isCleanPopularTrack(fakeTrack), isFalse);
      expect(MusicApiService.passesRandomPopularityFilter(fakeTrack, category: 'INTL'), isFalse);

      final kidzBop = Track(
        id: 'kb-1',
        title: 'FRIENDS',
        artist: 'KIDZ BOP Kids',
        artwork: 'https://example.com/k.jpg',
        duration: 174,
      );
      expect(MusicApiService.isCleanPopularTrack(kidzBop), isFalse);

      final unknownUploader = Track(
        id: 'unk-1',
        title: 'Random Song',
        artist: 'Unknown Bedroom Uploader',
        artwork: 'https://example.com/u.jpg',
        duration: 200,
        videoId: 'vid12345678',
      );
      expect(MusicApiService.passesRandomPopularityFilter(unknownUploader, category: 'INTL'), isFalse);
      expect(MusicApiService.passesRandomPopularityFilter(unknownUploader, category: 'ID'), isFalse);

      final alessiaTrack = Track(
        id: 'tb_1445043157',
        title: 'Stay',
        artist: 'Zedd & Alessia Cara',
        album: 'Stay - Single',
        artwork: 'https://example.com/stay.jpg',
        duration: 210,
        popularity: 94,
      );
      expect(MusicApiService.isCleanPopularTrack(alessiaTrack), isTrue);
      expect(MusicApiService.passesRandomPopularityFilter(alessiaTrack, category: 'INTL'), isTrue);
    });

    test('StorageService.getPlaylists always injects public Throwback 2016 - 2018 playlist even for returning users', () async {
      final existingUserPlaylist = Playlist(
        id: 'pl-custom-1',
        name: 'My Existing Playlist',
        cover: 'https://example.com/c.jpg',
        tracks: [],
      );
      SharedPreferences.setMockInitialValues({
        'mcmusic_playlists': '[${existingUserPlaylist.toJson().toString()}]',
      });

      final storage = StorageService();
      await storage.savePlaylists([existingUserPlaylist]);

      final playlists = await storage.getPlaylists();
      final throwback = playlists.where((p) => p.id == CuratedCatalog.throwbackPlaylistId).toList();
      expect(throwback.length, 1);
      expect(throwback.first.name, 'Throwback 2016 - 2018');
      expect(throwback.first.isPublicFeatured, isTrue);
      expect(throwback.first.tracks.length, greaterThanOrEqualTo(135));
    });

    test('All 141 Throwback 2016-2018 and 28 Gen Z Indo tracks have valid 11-char official studio videoIds', () {
      expect(CuratedCatalog.throwback2016To2018Tracks.length, 141);
      expect(CuratedCatalog.genZIndoPopularTracks.length, 28);

      const bannedLiveOrLyricsIds = {
        'a9iPpyxobzE',
        'teHXsgCy4fA',
        'TAXf09skiNw',
        'Svtr-p4mrQ8',
        '2-uJxAtiQgM',
        'i-gyZ35074k',
        'mP3cP_Mv9eo',
        'ttlTus58MNA',
        'USg8tx56PXA',
      };

      for (final t in [
        ...CuratedCatalog.throwback2016To2018Tracks,
        ...CuratedCatalog.genZIndoPopularTracks,
      ]) {
        expect(t.videoId, isNotNull, reason: '${t.title} (${t.id}) missing videoId');
        expect(Track.isValidVideoId(t.videoId!), isTrue,
            reason: '${t.title} has invalid videoId: ${t.videoId}');
        expect(bannedLiveOrLyricsIds.contains(t.videoId), isFalse,
            reason: '${t.title} still uses banned live/lyrics videoId: ${t.videoId}');
      }

      final theMiddle = CuratedCatalog.throwback2016To2018Tracks.firstWhere(
        (t) => t.title.toLowerCase() == 'the middle',
      );
      expect(theMiddle.videoId, 'rYPQtWOcGmQ');
    });

    test('Live VISIONOS stream via AudioProxyServer serves bytes=0-131071 and >2.5MB without 403 cutoff', () async {
      await HttpOverrides.runWithHttpOverrides(() async {
        MusicApiService.clearStreamCache();
        final api = MusicApiService();
        final proxyUrl = await api.resolveStreamUrlFromVideoId('r7zTKRonHXM', AudioQuality.high, true);
        expect(proxyUrl, isNotNull);
        expect(proxyUrl, contains('127.0.0.1'));

        final client = HttpClient();
        try {
          for (final range in ['bytes=0-131071', 'bytes=2500000-2631071']) {
            final req = await client.getUrl(Uri.parse(proxyUrl!));
            req.headers.set(HttpHeaders.rangeHeader, range);
            final res = await req.close().timeout(const Duration(seconds: 10));
            final bytes = await res.fold<List<int>>([], (acc, b) => acc..addAll(b));
            expect(res.statusCode, HttpStatus.partialContent, reason: 'Failed on $range');
            expect(bytes.length, 131072, reason: 'Wrong chunk size on $range');
          }
        } finally {
          client.close(force: true);
        }
      }, _DirectHttpOverrides());
    });
  });
}
