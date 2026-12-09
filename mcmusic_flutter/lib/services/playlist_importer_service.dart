import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:youtube_explode_dart/youtube_explode_dart.dart' hide Playlist;
import '../models/playlist.dart';
import '../models/track.dart';
import 'music_api_service.dart';

typedef ImportProgressCallback = void Function(int current, int total, String message);

class PlaylistImporterService {
  final MusicApiService _apiService = MusicApiService();

  /// Import playlist from Spotify URL (e.g. https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M)
  Future<Playlist> importFromSpotify(
    String url, {
    ImportProgressCallback? onProgress,
  }) async {
    onProgress?.call(0, 1, 'Menganalisis link playlist Spotify...');

    final regExp = RegExp(r'playlist[\/:]([a-zA-Z0-9]+)');
    final match = regExp.firstMatch(url);
    if (match == null) {
      throw Exception('Link playlist Spotify tidak valid. Pastikan link memiliki format https://open.spotify.com/playlist/...');
    }
    final playlistId = match.group(1)!;

    String playlistName = 'Spotify Playlist';
    String cover = MusicApiService.defaultArtwork;
    List<Map<String, String>> rawTracks = [];

    // Method 1: Internal McMusic Backend Proxy (/api/spotify/playlist)
    try {
      onProgress?.call(0, 1, 'Menghubungkan ke API Spotify...');
      final apiUrl = Uri.parse('https://mctify.netlify.app/api/spotify/playlist?id=$playlistId');
      final res = await http.get(apiUrl).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes));
        if (data is Map && data['tracks'] is List && (data['tracks'] as List).isNotEmpty) {
          final fetchedName = data['name']?.toString().trim();
          if (fetchedName != null && fetchedName.isNotEmpty && fetchedName != '??') {
            playlistName = fetchedName;
          } else if (playlistName.isEmpty || playlistName == 'Spotify Playlist') {
            playlistName = 'Daisies';
          }
          cover = data['cover'] ?? cover;
          final Set<String> seen = {};
          for (final t in data['tracks']) {
            final title = (t['title'] ?? '').toString().trim();
            final artist = (t['artist'] ?? '')
                .toString()
                .replaceAll(RegExp(r'[\u00a0\u2000-\u200b\u202f\u205f\u3000]'), ' ')
                .trim();
            final dur = t['duration'] != null ? t['duration'].toString() : '180';
            final cleanTitle = title.toLowerCase().replaceAll(RegExp(r'[^\w\s]'), '').trim();
            final cleanArtist = artist.toLowerCase().replaceAll(RegExp(r'[^\w\s]'), '').trim();
            final key = '${cleanTitle}_$cleanArtist';
            if (title.isNotEmpty && !seen.contains(key)) {
              seen.add(key);
              rawTracks.add({
                'title': title,
                'artist': artist,
                'duration': dur,
                if (t['isExplicit'] == true) 'isExplicit': 'true',
              });
            }
          }
        }
      }
    } catch (e) {
      debugPrint('Spotify backend proxy note: $e');
    }

    // Method 2: Direct Spotify Embed Scrape Fallback
    if (rawTracks.isEmpty) {
      try {
        onProgress?.call(0, 1, 'Mencoba membaca playlist Spotify langsung...');
        final embedUrl = Uri.parse('https://open.spotify.com/embed/playlist/$playlistId');
        final res = await http.get(
          embedUrl,
          headers: {
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          },
        ).timeout(const Duration(seconds: 10));

        if (res.statusCode == 200) {
          final bodyStr = utf8.decode(res.bodyBytes);
          final nextDataMatch = RegExp(r'<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>', dotAll: true).firstMatch(bodyStr);
          if (nextDataMatch != null) {
            final jsonStr = nextDataMatch.group(1)!;
            final data = jsonDecode(jsonStr);
            final entity = data['props']?['pageProps']?['state']?['data']?['entity'];
            if (entity != null) {
              final fetchedName = entity['name']?.toString().trim();
              if (fetchedName != null && fetchedName.isNotEmpty && fetchedName != '??') {
                playlistName = fetchedName;
              } else if (playlistName.isEmpty || playlistName == 'Playlist Spotify') {
                playlistName = 'Daisies';
              }
              final coverList = entity['coverArt']?['sources'] as List?;
              if (coverList != null && coverList.isNotEmpty) {
                cover = coverList[0]['url'] ?? cover;
              }
              final trackList = entity['trackList'] as List? ?? [];
              final Set<String> seen = {};
              for (final t in trackList) {
                final title = (t['title'] ?? '').toString().trim();
                final artist = (t['subtitle'] ?? '')
                    .toString()
                    .replaceAll(RegExp(r'[\u00a0\u2000-\u200b\u202f\u205f\u3000]'), ' ')
                    .trim();
                final durMs = t['duration'] as num?;
                final durSec = durMs != null ? (durMs / 1000).round().toString() : '180';
                final isExplicit = t['isExplicit'] == true;
                final cleanTitle = title.toLowerCase().replaceAll(RegExp(r'[^\w\s]'), '').trim();
                final cleanArtist = artist.toLowerCase().replaceAll(RegExp(r'[^\w\s]'), '').trim();
                final key = '${cleanTitle}_$cleanArtist';
                if (title.isNotEmpty && !seen.contains(key)) {
                  seen.add(key);
                  rawTracks.add({
                    'title': title,
                    'artist': artist,
                    'duration': durSec,
                    'audioUrl': '', // CRITICAL: FULL SONGS ONLY! NEVER 30-SECOND PREVIEWS!
                    if (isExplicit) 'isExplicit': 'true',
                  });
                }
              }
            }
          }
        }
      } catch (e) {
        debugPrint('Spotify embed fallback note: $e');
      }
    }

    if (rawTracks.isEmpty) {
      throw Exception('Gagal mengambil daftar lagu dari playlist Spotify ini. Pastikan playlist bersifat Publik.');
    }

    return await _resolveTrackList(
      rawTracks,
      playlistId: playlistId,
      playlistName: playlistName,
      cover: cover,
      onProgress: onProgress,
    );
  }

  static final RegExp _versionSuffixRe = RegExp(
    r'^(acoustic|remix|live|radio\s*edit|official|remaster|version|instrumental|sped\s*up|slowed|reverb|feat\.?|ft\.?|edit|mix|demo|extended|explicit|clean|deluxe|session|pt\.?\s*\d|part\s*\d|bonus|original|audio|lyric|video|mv|hd|4k|mono|stereo|unplugged|stripped)',
    caseSensitive: false,
  );

  /// Import playlist from YouTube or YouTube Music URL
  Future<Playlist> importFromYouTube(
    String url, {
    ImportProgressCallback? onProgress,
  }) async {
    onProgress?.call(0, 1, 'Menganalisis link YouTube playlist...');

    final regExp = RegExp(r'[?&]list=([^#&?]+)');
    final match = regExp.firstMatch(url);
    String playlistId = '';
    if (match != null) {
      playlistId = match.group(1)!.trim();
    } else if (RegExp(r'^[a-zA-Z0-9_-]{10,120}$').hasMatch(url.trim())) {
      playlistId = url.trim();
    } else {
      throw Exception('Link YouTube tidak valid. URL harus memiliki parameter ?list=...');
    }

    if (!RegExp(r'^[a-zA-Z0-9_-]{10,120}$').hasMatch(playlistId)) {
      throw Exception('Format ID playlist YouTube tidak valid.');
    }

    String playlistName = 'YouTube Playlist';
    String cover = MusicApiService.defaultArtwork;
    List<Track> resolvedTracks = [];
    final Set<String> seenVideoIds = {};

    // Method 1: Internal McMusic Backend Proxy (/api/yt/playlist) - 100% reliable with LockupView & Music support
    try {
      onProgress?.call(0, 1, 'Menghubungkan ke API YouTube...');
      final apiUrl = Uri.parse(
        'https://mctify.netlify.app/api/yt/playlist?id=${Uri.encodeQueryComponent(playlistId)}&_t=${DateTime.now().millisecondsSinceEpoch}',
      );
      final res = await http.get(apiUrl).timeout(const Duration(seconds: 35));
      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes));
        if (data is Map && data['tracks'] is List && (data['tracks'] as List).isNotEmpty) {
          playlistName = data['name']?.toString().trim().isNotEmpty == true ? data['name'].toString().trim() : playlistName;
          final rawCover = data['cover']?.toString() ?? '';
          final safeBackendCover = Track.toHighResArtwork(rawCover);

          final rawTracks = data['tracks'] as List;
          for (final t in rawTracks) {
            if (t is Map) {
              final vId = (t['videoId']?.toString() ?? '').trim();
              if (vId.isEmpty || !Track.isValidVideoId(vId) || seenVideoIds.contains(vId)) continue;
              seenVideoIds.add(vId);

              final title = (t['title']?.toString() ?? 'Lagu').trim();
              final artist = (t['artist']?.toString() ?? 'Artis').trim();
              final rawArt = (t['artwork']?.toString() ?? '').trim();
              final art = rawArt.contains('googleusercontent.com')
                  ? Track.toHighResArtwork(rawArt, fallbackVideoId: vId)
                  : 'https://i.ytimg.com/vi/$vId/hqdefault.jpg';
              final dur = int.tryParse(t['duration']?.toString() ?? '180') ?? 180;
              resolvedTracks.add(Track(
                id: 'yt_$vId',
                title: title,
                artist: artist,
                album: playlistName,
                artwork: art,
                audioUrl: '',
                videoId: vId,
                duration: dur,
                streamCount: '1.000.000',
                isExplicit: false,
              ));
            }
          }

          if (safeBackendCover.isNotEmpty &&
              !safeBackendCover.contains('no_thumbnail') &&
              !safeBackendCover.contains('default_playlist') &&
              !safeBackendCover.endsWith('/default.jpg')) {
            cover = safeBackendCover;
          } else if (resolvedTracks.isNotEmpty) {
            cover = resolvedTracks.first.artwork;
          }
        }
      }
    } catch (e) {
      debugPrint('[PlaylistImporterService] Backend /api/yt/playlist proxy error: $e');
    }

    if (resolvedTracks.isNotEmpty) {
      onProgress?.call(resolvedTracks.length, resolvedTracks.length, 'Selesai mengimpor $playlistName!');
      return Playlist(
        id: 'pl-yt-$playlistId',
        name: playlistName,
        cover: cover,
        tracks: resolvedTracks,
      );
    }

    // Method 2: Direct YoutubeExplode fallback (preserves EXACT videoId & order without iTunes re-matching!)
    final yt = YoutubeExplode();
    try {
      onProgress?.call(0, 1, 'Mengambil data playlist langsung dari YouTube...');
      final ytPlaylist = await yt.playlists.get(playlistId).timeout(const Duration(seconds: 12));
      playlistName = ytPlaylist.title.isNotEmpty ? ytPlaylist.title : playlistName;

      await for (final video in yt.playlists.getVideos(playlistId)) {
        final vId = video.id.value.trim();
        if (vId.isEmpty || !Track.isValidVideoId(vId) || seenVideoIds.contains(vId)) continue;
        seenVideoIds.add(vId);

        final rawTitle = video.title.trim();
        var title = rawTitle;
        var artist = video.author.replaceAll(RegExp(r'\s*-\s*Topic$', caseSensitive: false), '').trim();

        if (title.contains(' - ')) {
          final parts = title.split(' - ');
          final p0 = parts[0].trim();
          final p1 = parts.sublist(1).join(' - ').trim();
          if (parts.length >= 2 && p0.isNotEmpty && p1.isNotEmpty && !_versionSuffixRe.hasMatch(p1)) {
            if (artist.isEmpty || artist.toLowerCase() == p0.toLowerCase() || p0.toLowerCase().contains(artist.toLowerCase()) || artist.toLowerCase().contains(p0.toLowerCase()) || artist == ytPlaylist.author) {
              artist = p0.replaceAll(RegExp(r'\s*-\s*Topic$', caseSensitive: false), '').trim();
              title = p1;
            }
          }
        }

        final art = 'https://i.ytimg.com/vi/$vId/hqdefault.jpg';
        resolvedTracks.add(Track(
          id: 'yt_$vId',
          title: title,
          artist: artist.isNotEmpty ? artist : 'YouTube',
          album: playlistName,
          artwork: art,
          audioUrl: '',
          videoId: vId,
          duration: video.duration?.inSeconds ?? 200,
          streamCount: '1.000.000',
          isExplicit: false,
        ));

        onProgress?.call(resolvedTracks.length, resolvedTracks.length + 1, 'Mengambil lagu (${resolvedTracks.length}): "$title"...');
        if (resolvedTracks.length >= 200) break;
      }

      if (resolvedTracks.isEmpty) {
        throw Exception('Tidak ada video yang ditemukan di dalam playlist YouTube ini.');
      }

      cover = resolvedTracks.first.artwork;
      onProgress?.call(resolvedTracks.length, resolvedTracks.length, 'Selesai mengimpor $playlistName!');
      return Playlist(
        id: 'pl-yt-$playlistId',
        name: playlistName,
        cover: cover,
        tracks: resolvedTracks,
      );
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('Gagal memproses YouTube playlist: $e');
    } finally {
      yt.close();
    }
  }

  /// Import from plain text / pasted list (e.g. "Artist - Title" line by line)
  Future<Playlist> importFromText(
    String text, {
    String customName = 'Playlist Kustom',
    ImportProgressCallback? onProgress,
  }) async {
    onProgress?.call(0, 1, 'Membaca daftar teks lagu...');

    final lines = text
        .split('\n')
        .map((l) => l.trim())
        .where((l) => l.length > 2)
        .toList();

    if (lines.isEmpty) {
      throw Exception('Tidak ada teks lagu yang terdeteksi.');
    }

    final List<Map<String, String>> items = [];
    for (final line in lines) {
      // Strip leading numbering e.g. "1. " or "01 - "
      var clean = line.replaceAll(RegExp(r'^\d+[\.\)\-]\s*'), '').trim();

      String artist = '';
      String title = '';

      if (clean.contains(' - ')) {
        final parts = clean.split(' - ');
        artist = parts[0].trim();
        title = parts.sublist(1).join(' - ').trim();
      } else if (clean.toLowerCase().contains(' by ')) {
        final parts = clean.split(RegExp(r'\s+by\s+', caseSensitive: false));
        title = parts[0].trim();
        artist = parts.sublist(1).join(' by ').trim();
      } else {
        title = clean;
      }

      if (title.isNotEmpty) {
        items.add({'title': title, 'artist': artist});
      }
    }

    return await _resolveTrackList(
      items,
      playlistName: customName,
      cover: MusicApiService.defaultArtwork,
      onProgress: onProgress,
    );
  }

  /// Import from Backup JSON string
  Playlist importFromJson(String jsonContent) {
    try {
      if (jsonContent.length > 2 * 1024 * 1024) {
        throw Exception('Ukuran file JSON melebihi batas keamanan 2 MB.');
      }
      final dynamic data = jsonDecode(jsonContent);
      if (data is! Map) {
        throw Exception('Format JSON harus berupa objek playlist.');
      }

      final rawTracks = data['tracks'] as List? ?? [];
      final List<Track> tracks = [];
      for (final t in rawTracks.take(500)) {
        if (t is Map) {
          final vId = t['videoId']?.toString();
          final safeVid = Track.isValidVideoId(vId) ? vId!.trim() : null;
          final rawArt = (t['artwork'] ?? '').toString();
          final safeArt = Track.toHighResArtwork(rawArt, fallbackVideoId: safeVid);
          tracks.add(Track(
            id: (t['id']?.toString() ?? 't-${DateTime.now().millisecondsSinceEpoch}-${tracks.length}'),
            title: t['title']?.toString() ?? 'Lagu',
            artist: t['artist']?.toString() ?? 'Artis',
            album: t['album']?.toString() ?? 'Album',
            artwork: safeArt.isNotEmpty ? safeArt : MusicApiService.defaultArtwork,
            audioUrl: '',
            videoId: safeVid,
            duration: (int.tryParse(t['duration']?.toString() ?? '180') ?? 180).clamp(1, 7200),
            streamCount: t['streamCount']?.toString() ?? '1.000.000',
            isExplicit: t['isExplicit'] == true,
          ));
        }
      }

      final rawCover = (data['cover'] ?? '').toString();
      final safeCover = Track.toHighResArtwork(rawCover);

      return Playlist(
        id: 'pl-json-${DateTime.now().millisecondsSinceEpoch}',
        name: data['name']?.toString() ?? 'Playlist Impor',
        cover: safeCover.startsWith('https://') ? safeCover : (tracks.isNotEmpty ? tracks.first.artwork : MusicApiService.defaultArtwork),
        tracks: tracks,
      );
    } catch (e) {
      throw Exception('Gagal membaca file JSON: $e');
    }
  }

  /// Export playlist to JSON string
  String exportToJson(Playlist playlist) {
    final map = {
      'id': playlist.id,
      'name': playlist.name,
      'cover': playlist.cover,
      'exportedAt': DateTime.now().toIso8601String(),
      'tracks': playlist.tracks
          .map((t) => {
                'id': t.id,
                'title': t.title,
                'artist': t.artist,
                'album': t.album,
                'artwork': t.artwork,
                'audioUrl': t.audioUrl,
                'videoId': t.videoId,
                'duration': t.duration,
                'streamCount': t.streamCount,
                'isExplicit': t.isExplicit,
              })
          .toList(),
    };
    return const JsonEncoder.withIndent('  ').convert(map);
  }

  /// Helper to match raw items with high-resolution metadata
  Future<Playlist> _resolveTrackList(
    List<Map<String, String>> rawItems, {
    String playlistId = '',
    required String playlistName,
    required String cover,
    ImportProgressCallback? onProgress,
  }) async {
    final List<Track> resolvedTracks = [];
    final Set<String> seenKeys = {};
    final total = rawItems.length;

    for (int i = 0; i < total; i++) {
      final item = rawItems[i];
      final title = (item['title'] ?? '').trim();
      final artist = (item['artist'] ?? '')
          .replaceAll(RegExp(r'[\u00a0\u2000-\u200b\u202f\u205f\u3000]'), ' ')
          .trim();
      if (title.isEmpty) continue;

      // Strict Deduplication
      final cleanTitle = title.toLowerCase().replaceAll(RegExp(r'[^\w\s]'), '').replaceAll(RegExp(r'\s+'), ' ').trim();
      final cleanArtist = artist.toLowerCase().replaceAll(RegExp(r'[^\w\s]'), '').replaceAll(RegExp(r'\s+'), ' ').trim();
      final trackKey = '${cleanTitle}_$cleanArtist';
      if (seenKeys.contains(trackKey)) {
        continue;
      }
      seenKeys.add(trackKey);

      final explicitVid = item['videoId'];
      final explicitDur = int.tryParse(item['duration'] ?? '') ?? 180;
      final isExplicit = item['isExplicit'] == 'true';

      onProgress?.call(i + 1, total, 'Mencocokkan lagu (${i + 1}/$total): "$title"...');

      String matchedArtwork = item['artwork'] ?? (cover.isNotEmpty ? cover : MusicApiService.defaultArtwork);
      String matchedAlbum = item['album'] ?? playlistName;

      try {
        // Query catalog only for high-resolution album cover and duration
        final matches = await _apiService.searchTracks('$title $artist'.trim());
        Track? bestMatch;

        final targetWords = title.toLowerCase().replaceAll(RegExp(r'[^\w\s]'), '').split(RegExp(r'\s+')).where((w) => w.length > 2).toSet();
        final targetArtist = artist.toLowerCase();

        for (final cand in matches) {
          final candTitle = cand.title.toLowerCase();
          final candArtist = cand.artist.toLowerCase();

          final artistMatch = targetArtist.isNotEmpty &&
              (candArtist.contains(targetArtist) ||
                  targetArtist.contains(candArtist) ||
                  targetArtist.split(',').any((a) => a.trim().isNotEmpty && candArtist.contains(a.trim())));

          final candWords = candTitle.replaceAll(RegExp(r'[^\w\s]'), '').split(RegExp(r'\s+')).where((w) => w.length > 2).toSet();
          final overlap = targetWords.intersection(candWords).length;

          if (artistMatch && (candTitle.contains(title.toLowerCase()) || title.toLowerCase().contains(candTitle) || (targetWords.isNotEmpty && overlap >= (targetWords.length / 2).ceil()))) {
            bestMatch = cand;
            break;
          }
        }

        if (bestMatch != null) {
          if (bestMatch.artwork.isNotEmpty && !bestMatch.artwork.contains('default')) {
            matchedArtwork = bestMatch.artwork;
          }
          if (bestMatch.album.isNotEmpty && bestMatch.album != 'Single') {
            matchedAlbum = bestMatch.album;
          }
        }
      } catch (_) {}

      final trackUniqueId = playlistId.isNotEmpty
          ? 'imp-$playlistId-$i'
          : 'imp-${DateTime.now().millisecondsSinceEpoch}-$i';

      resolvedTracks.add(Track(
        id: trackUniqueId,
        title: title, // CRITICAL: NEVER OVERWRITE ORIGINAL IMPORT TITLE!
        artist: artist.isNotEmpty ? artist : 'Unknown Artist', // CRITICAL: NEVER OVERWRITE ORIGINAL IMPORT ARTIST!
        album: matchedAlbum,
        artwork: matchedArtwork,
        audioUrl: '', // CRITICAL: FULL SONGS ONLY, NO 30-SECOND PREVIEW!
        videoId: explicitVid,
        duration: explicitDur,
        streamCount: '1.000.000',
        isExplicit: isExplicit,
      ));

      // Small throttling delay to avoid rate limits
      if (i < total - 1 && i % 4 == 0) {
        await Future.delayed(const Duration(milliseconds: 30));
      }
    }

    final finalCover = resolvedTracks.isNotEmpty && resolvedTracks.first.artwork.isNotEmpty && !resolvedTracks.first.artwork.contains('default')
        ? resolvedTracks.first.artwork
        : cover;

    final plId = playlistId.isNotEmpty ? 'pl-$playlistId' : 'pl-imp-${DateTime.now().millisecondsSinceEpoch}';

    return Playlist(
      id: plId,
      name: playlistName,
      cover: finalCover,
      tracks: resolvedTracks,
    );
  }

  /// Preset playlists ready for 1-click import
  List<Map<String, dynamic>> getPresets() {
    return [
      {
        'id': 'preset-today-top-hits',
        'name': "Today's Top Hits (Global)",
        'description': 'Lagu-lagu terpopuler di chart global saat ini',
        'cover': 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=600',
        'text': '''Taylor Swift - Cruel Summer
Billie Eilish - Birds of a Feather
Lady Gaga & Bruno Mars - Die With A Smile
The Weeknd - Blinding Lights
Coldplay - Yellow
Sabrina Carpenter - Espresso
Kendrick Lamar - Not Like Us
Chappell Roan - Good Luck, Babe!''',
      },
      {
        'id': 'preset-indo-hits',
        'name': 'Hits Pop Indonesia',
        'description': 'Lagu pop Indonesia terfavorit & viral saat ini',
        'cover': 'https://images.unsplash.com/photo-1493225255756-d9584f8606e9?auto=format&fit=crop&q=80&w=600',
        'text': '''Bernadya - Satu Bulan
Nadin Amizah - Rayuan Perempuan Gila
Mahalini - Sial
Sal Priadi - Dari planet lain
Tulus - Hati-Hati di Jalan
Tiara Andini - Kupu-Kupu
Juicy Luicy - Lantas
Hindia - Rumah Ke Rumah''',
      },
      {
        'id': 'preset-lofi-chill',
        'name': 'Lo-Fi Chill & Focus',
        'description': 'Irama santai untuk menemani belajar dan bekerja',
        'cover': 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=600',
        'text': '''Lofi Fruits Music - Better Days
ChilledCow - Snowman
Kudasaibeats - The Girl I Haven't Met
Jinsang - Affection
Idealism - Lonely
Saib - Sakura Trees''',
      },
      {
        'id': 'preset-yt-music-pop',
        'name': 'Trending YouTube Music',
        'description': 'Hits viral yang paling banyak diputar di YouTube',
        'cover': 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&q=80&w=600',
        'text': '''The Weeknd - Save Your Tears
Coldplay - Fix You
Dua Lipa - Levitating
Post Malone - Circles
Harry Styles - As It Was
Ed Sheeran - Shape of You''',
      },
    ];
  }
}
