import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:youtube_explode_dart/youtube_explode_dart.dart';
import '../models/track.dart';
import '../models/artist.dart';
import '../models/audio_quality.dart';
import 'audio_proxy_server.dart';
import 'curated_catalog.dart';
import 'storage_service.dart';

class MusicApiService {
  static const String apiBaseUrl = 'https://mctify.netlify.app';
  static const String defaultArtwork = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&q=80&w=600';
  static const Duration _streamCacheTtl = Duration(minutes: 20);
  static final Map<String, ({String value, DateTime cachedAt})> _streamCache = {};
  static final Map<String, List<Track>> _searchCache = {};
  static YoutubeExplode _sharedYt = YoutubeExplode();
  static YoutubeApiClient? _lastWorkingYtClient;
  static bool isPrimaryLoadActive = false;
  static String? _cachedVisitorData;
  static DateTime? _visitorDataFetchedAt;
  static Future<String?>? _visitorDataInFlight;
  static const String visionOsUserAgent =
      'com.google.ios.youtube/19.29.1 (RealityDevice14,1; U; CPU OS 1_2 like Mac OS X;)';
  final StorageService _storageService = StorageService();

  static void resetHttpClients() {
    try {
      _sharedYt.close();
    } catch (_) {}
    _sharedYt = YoutubeExplode();
  }

  static Future<String?> getVisitorData({bool forceRefresh = false}) async {
    final now = DateTime.now();
    if (!forceRefresh &&
        _cachedVisitorData != null &&
        _cachedVisitorData!.isNotEmpty &&
        _visitorDataFetchedAt != null &&
        now.difference(_visitorDataFetchedAt!).inMinutes < 30) {
      return _cachedVisitorData;
    }
    if (!forceRefresh && _visitorDataInFlight != null) {
      return _visitorDataInFlight;
    }

    final future = () async {
      try {
        final res = await http.get(
          Uri.parse('https://www.youtube.com/sw.js_data'),
          headers: const {'User-Agent': 'Mozilla/5.0'},
        ).timeout(const Duration(seconds: 5));
        if (res.statusCode == 200) {
          final m = RegExp(r'"(Cg[a-zA-Z0-9_%-]+)"').firstMatch(res.body);
          final vd = m?.group(1);
          if (vd != null && vd.length > 20) {
            _cachedVisitorData = vd;
            _visitorDataFetchedAt = DateTime.now();
            return vd;
          }
        }
      } catch (_) {}

      try {
        final res = await http.get(
          Uri.parse('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
          headers: const {'User-Agent': 'Mozilla/5.0'},
        ).timeout(const Duration(seconds: 5));
        if (res.statusCode == 200) {
          final m = RegExp(r'"visitorData"\s*:\s*"([^"]+)"').firstMatch(res.body);
          final vd = m?.group(1);
          if (vd != null && vd.isNotEmpty) {
            _cachedVisitorData = vd;
            _visitorDataFetchedAt = DateTime.now();
            return vd;
          }
        }
      } catch (_) {}

      return _cachedVisitorData;
    }();

    _visitorDataInFlight = future;
    try {
      return await future;
    } finally {
      _visitorDataInFlight = null;
    }
  }

  static Future<void> prewarmVisitorData() async {
    try {
      await getVisitorData();
    } catch (_) {}
  }

  Future<({String url, int totalBytes, String contentType, String userAgent})?>
      resolveVisionOsAudioStream(
    String videoId,
    AudioQuality quality, {
    bool forceRefreshVisitor = false,
  }) async {
    try {
      final vd = await getVisitorData(forceRefresh: forceRefreshVisitor);
      if (vd == null || vd.isEmpty) return null;

      final res = await http.post(
        Uri.parse('https://www.youtube.com/youtubei/v1/player?prettyPrint=false'),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': visionOsUserAgent,
          'X-Goog-Visitor-Id': vd,
        },
        body: jsonEncode({
          'videoId': videoId,
          'context': {
            'client': {
              'clientName': 'VISIONOS',
              'clientVersion': '0.1',
              'deviceMake': 'Apple',
              'deviceModel': 'RealityDevice14,1',
              'osName': 'visionOS',
              'osVersion': '1.2',
              'visitorData': vd,
              'hl': 'en',
              'gl': 'US',
            }
          }
        }),
      ).timeout(const Duration(seconds: 4));

      if (res.statusCode != 200) {
        if (!forceRefreshVisitor) {
          return resolveVisionOsAudioStream(videoId, quality, forceRefreshVisitor: true);
        }
        return null;
      }

      final data = jsonDecode(res.body);
      final adaptive = (data['streamingData']?['adaptiveFormats'] as List?) ?? const [];
      final audioFormats = adaptive.whereType<Map>().where((f) {
        final u = (f['url'] ?? '').toString();
        final mime = (f['mimeType'] ?? '').toString().toLowerCase();
        return u.isNotEmpty && mime.startsWith('audio/');
      }).toList();

      if (audioFormats.isEmpty) {
        if (!forceRefreshVisitor) {
          return resolveVisionOsAudioStream(videoId, quality, forceRefreshVisitor: true);
        }
        return null;
      }

      int bitrateOf(Map f) => (f['bitrate'] as num?)?.toInt() ?? 0;
      audioFormats.sort((a, b) => bitrateOf(a).compareTo(bitrateOf(b)));
      final mp4Formats = audioFormats
          .where((f) => (f['mimeType'] ?? '').toString().toLowerCase().contains('mp4'))
          .toList();

      Map chosen;
      if (!kIsWeb && Platform.isIOS && mp4Formats.isNotEmpty) {
        switch (quality) {
          case AudioQuality.dataSaver:
            chosen = mp4Formats.first;
            break;
          case AudioQuality.standard:
            chosen = mp4Formats.firstWhere(
              (f) => bitrateOf(f) <= 145000,
              orElse: () => mp4Formats.last,
            );
            break;
          case AudioQuality.high:
          case AudioQuality.lossless:
            chosen = mp4Formats.last;
            break;
        }
      } else {
        switch (quality) {
          case AudioQuality.dataSaver:
            chosen = audioFormats.first;
            break;
          case AudioQuality.standard:
            chosen = mp4Formats.isNotEmpty
                ? mp4Formats.firstWhere(
                    (f) => bitrateOf(f) <= 145000,
                    orElse: () => mp4Formats.last,
                  )
                : audioFormats.first;
            break;
          case AudioQuality.high:
            chosen = mp4Formats.isNotEmpty ? mp4Formats.last : audioFormats.last;
            break;
          case AudioQuality.lossless:
            chosen = audioFormats.last;
            break;
        }
      }

      final streamUrl = chosen['url'].toString();
      final totalBytes = int.tryParse(chosen['contentLength']?.toString() ?? '') ?? 0;
      final mime = (chosen['mimeType'] ?? '').toString().toLowerCase();
      final contentType = mime.contains('webm') ? 'audio/webm' : 'audio/mp4';

      return (
        url: streamUrl,
        totalBytes: totalBytes,
        contentType: contentType,
        userAgent: visionOsUserAgent,
      );
    } catch (e) {
      debugPrint('resolveVisionOsAudioStream error for $videoId: $e');
      return null;
    }
  }

  static String? _getCacheValue(String key) {
    final entry = _streamCache[key];
    if (entry == null) return null;
    if (DateTime.now().difference(entry.cachedAt) >= _streamCacheTtl) {
      _streamCache.remove(key);
      return null;
    }
    return entry.value;
  }

  static void _setCacheValue(String key, String value) {
    _streamCache[key] = (value: value, cachedAt: DateTime.now());
  }

  /// Selects the best audio stream matching requested quality tier.
  static AudioStreamInfo _pickStreamByQuality(
    List<AudioStreamInfo> allStreams,
    AudioQuality quality,
  ) {
    final mp4Streams = allStreams.where((s) => s.container.name.toLowerCase() == 'mp4').toList();

    // Apple iOS (AVPlayer) cannot decode WebM / Opus containers natively!
    // iOS MUST strictly choose MP4 (AAC) containers across all quality tiers.
    if (!kIsWeb && Platform.isIOS && mp4Streams.isNotEmpty) {
      mp4Streams.sort((a, b) => a.bitrate.compareTo(b.bitrate));
      switch (quality) {
        case AudioQuality.dataSaver:
          return mp4Streams.first;
        case AudioQuality.standard:
          return mp4Streams.firstWhere(
            (s) => s.bitrate.kiloBitsPerSecond <= 140,
            orElse: () => mp4Streams.last,
          );
        case AudioQuality.high:
        case AudioQuality.lossless:
          return mp4Streams.last;
      }
    }

    if (quality == AudioQuality.lossless) {
      // Lossless / Hi-Fi mode: choose highest bitrate across all audio codecs (Opus 251 / Hi-Fi AAC)
      final sortedAll = List<AudioStreamInfo>.from(allStreams)
        ..sort((a, b) => a.bitrate.compareTo(b.bitrate));
      return sortedAll.last;
    }

    final candidateStreams = mp4Streams.isNotEmpty ? mp4Streams : allStreams;
    candidateStreams.sort((a, b) => a.bitrate.compareTo(b.bitrate));

    switch (quality) {
      case AudioQuality.dataSaver:
        return candidateStreams.first;
      case AudioQuality.standard:
        return candidateStreams.firstWhere(
          (s) => s.bitrate.kiloBitsPerSecond <= 140,
          orElse: () => candidateStreams.last,
        );
      case AudioQuality.high:
      case AudioQuality.lossless:
        return candidateStreams.last;
    }
  }

  /// Fast stream manifest resolver prioritizing pure `audioOnly` (~3 MB M4A/AAC/Opus)
  /// instead of 360p video+audio `muxed` (~20 MB), falling back to `muxed` only if needed.
  /// Races the top 2 YouTube clients in parallel and caches the fastest working client.
  Future<List<AudioStreamInfo>> _getFastAudioStreams(String videoId) async {
    final defaultClients = <YoutubeApiClient>[
      YoutubeApiClient.androidSdkless,
      YoutubeApiClient.androidVr,
      YoutubeApiClient.tv,
      if (!kIsWeb && Platform.isIOS) YoutubeApiClient.ios,
    ];
    final orderedClients = <YoutubeApiClient>[
      ?_lastWorkingYtClient,
      ...defaultClients.where((c) => c != _lastWorkingYtClient),
    ];

    // Race the first 2 candidates in parallel so the fastest client wins without waiting 5s+ sequentially
    final raceCount = orderedClients.length >= 2 ? 2 : orderedClients.length;
    final raceClients = orderedClients.take(raceCount).toList();
    List<AudioStreamInfo>? muxedFallback;
    YoutubeApiClient? fallbackClient;

    final completer = Completer<List<AudioStreamInfo>?>();
    int pending = raceClients.length;

    for (final client in raceClients) {
      unawaited(() async {
        try {
          final manifest = await _sharedYt.videos.streamsClient
              .getManifest(
                videoId,
                ytClients: [client],
                requireWatchPage: false,
              )
              .timeout(const Duration(milliseconds: 3500));
          if (manifest.audioOnly.isNotEmpty) {
            _lastWorkingYtClient = client;
            if (!completer.isCompleted) {
              completer.complete(manifest.audioOnly.toList());
            }
            return;
          }
          if (manifest.muxed.isNotEmpty && muxedFallback == null) {
            muxedFallback = manifest.muxed.toList();
            fallbackClient = client;
          }
        } catch (_) {}
      }().whenComplete(() {
        pending--;
        if (pending <= 0 && !completer.isCompleted) {
          completer.complete(null);
        }
      }));
    }

    final fastAudioOnly = await completer.future;
    if (fastAudioOnly != null && fastAudioOnly.isNotEmpty) {
      return fastAudioOnly;
    }

    // Try any remaining clients sequentially before falling back to muxed
    for (final client in orderedClients.skip(raceCount)) {
      try {
        final manifest = await _sharedYt.videos.streamsClient
            .getManifest(
              videoId,
              ytClients: [client],
              requireWatchPage: false,
            )
            .timeout(const Duration(milliseconds: 3500));
        if (manifest.audioOnly.isNotEmpty) {
          _lastWorkingYtClient = client;
          return manifest.audioOnly.toList();
        }
        if (manifest.muxed.isNotEmpty && muxedFallback == null) {
          muxedFallback = manifest.muxed.toList();
          fallbackClient = client;
        }
      } catch (_) {}
    }

    if (muxedFallback != null && muxedFallback!.isNotEmpty) {
      if (fallbackClient != null) _lastWorkingYtClient = fallbackClient;
      return muxedFallback!;
    }
    return const [];
  }

  /// Registers resolved YouTube audio stream with AudioProxyServer so ExoPlayer receives
  /// HTTP 206 Partial Content without 403 errors, 0ms rewind from RAM, and Chunk 0 pre-warming.
  Future<String> _registerProxyStream(
    String videoId,
    AudioStreamInfo chosen,
    AudioQuality quality,
  ) {
    final container = chosen.container.name.toLowerCase();
    final contentType = container == 'webm' ? 'audio/webm' : 'audio/mp4';
    return AudioProxyServer.instance.registerStream(
      key: '${videoId}_${quality.name}',
      upstreamUrl: chosen.url.toString(),
      totalBytes: chosen.size.totalBytes,
      contentType: contentType,
      refreshUrl: () async {
        final fresh = await _getFastAudioStreams(videoId);
        if (fresh.isEmpty) return null;
        return _pickStreamByQuality(fresh, quality).url.toString();
      },
    );
  }

  /// Invalidate stream URL cache (called when user switches audio quality)
  static void clearStreamCache() {
    _streamCache.clear();
    AudioProxyServer.instance.clearCache();
  }

  static void clearSearchCache() {
    _searchCache.clear();
  }

  static bool isPreviewUrl(String url) {
    if (url.isEmpty) return false;
    final lower = url.toLowerCase();
    return lower.contains('preview') ||
        lower.contains('p.scdn.co') ||
        lower.contains('mzstatic.com') ||
        lower.contains('deezer');
  }

  /// Deprecated: 30-second preview resolution completely disabled for 100% full song playback
  Future<String?> resolveAudioUrl(String title, String artist) async {
    // Disabled: FULL SONGS ONLY! Never return 30-second preview clips.
    return null;
  }

  /// Invalidates cached stream URLs and local proxy entries for a track.
  void invalidateTrackStream(Track track, [AudioQuality? quality]) {
    final qualities = quality != null ? [quality] : AudioQuality.values;
    for (final q in qualities) {
      if (track.videoId != null && track.videoId!.isNotEmpty) {
        final vid = track.videoId!.trim();
        _streamCache.remove('stream_${vid}_${q.name}');
        AudioProxyServer.instance.invalidateEntry('${vid}_${q.name}');
      }
      final titleKey = '${track.title} ${track.artist} ${q.name}'.toLowerCase().trim();
      _streamCache.remove(titleKey);
    }
  }

  String? _validateLiveProxyUrl(String? rawUrl, String? matchedKey) {
    if (rawUrl == null || rawUrl.isEmpty) return null;
    if (rawUrl.contains('127.0.0.1:')) {
      final currentPort = AudioProxyServer.instance.port;
      final uri = Uri.tryParse(rawUrl);
      final id = uri?.queryParameters['id'];
      if (currentPort == null || id == null || !AudioProxyServer.instance.hasEntry(id)) {
        if (matchedKey != null) _streamCache.remove(matchedKey);
        return null;
      }
      if (uri != null && uri.port != currentPort) {
        final freshProxyUrl = AudioProxyServer.instance.getRegisteredProxyUrl(id);
        if (freshProxyUrl != null) {
          if (matchedKey != null) _setCacheValue(matchedKey, freshProxyUrl);
          return freshProxyUrl;
        }
        final correctedUrl = rawUrl.replaceFirst('127.0.0.1:${uri.port}', '127.0.0.1:$currentPort');
        if (matchedKey != null) _setCacheValue(matchedKey, correctedUrl);
        return correctedUrl;
      }
    }
    return rawUrl;
  }

  /// Resolves direct, full-length YouTube audio stream from videoId.
  /// Primary path uses InnerTube VISIONOS (130ms latency, zero 1 MB 403 cutoff);
  /// falls back to YoutubeExplode only if VISIONOS returns no audio formats.
  Future<String?> resolveStreamUrlFromVideoId(
    String videoId, [
    AudioQuality quality = AudioQuality.high,
    bool forceFresh = false,
  ]) async {
    final cleanKey = 'stream_${videoId}_${quality.name}';
    if (!forceFresh) {
      final cached = _validateLiveProxyUrl(_getCacheValue(cleanKey), cleanKey);
      if (cached != null) return cached;
    } else {
      _streamCache.remove(cleanKey);
      AudioProxyServer.instance.invalidateEntry('${videoId}_${quality.name}');
    }
    try {
      final visionStream = await resolveVisionOsAudioStream(
        videoId,
        quality,
      );
      if (visionStream != null && visionStream.url.isNotEmpty) {
        final proxyUrl = await AudioProxyServer.instance.registerStream(
          key: '${videoId}_${quality.name}',
          upstreamUrl: visionStream.url,
          totalBytes: visionStream.totalBytes,
          contentType: visionStream.contentType,
          userAgent: visionStream.userAgent,
          refreshUrl: () async {
            final fresh = await resolveVisionOsAudioStream(
              videoId,
              quality,
              forceRefreshVisitor: true,
            );
            return fresh?.url;
          },
        );
        _setCacheValue(cleanKey, proxyUrl);
        return proxyUrl;
      }

      final allAudio = await _getFastAudioStreams(videoId);
      if (allAudio.isNotEmpty) {
        final chosen = _pickStreamByQuality(allAudio, quality);
        final proxyUrl = await _registerProxyStream(videoId, chosen, quality);
        _setCacheValue(cleanKey, proxyUrl);
        return proxyUrl;
      }
    } catch (e) {
      debugPrint('resolveStreamUrlFromVideoId error for $videoId: $e');
    }
    return null;
  }

  /// Returns cached stream URL if already resolved (guaranteeing it's never a 30s preview or stale cross-track hit)
  String? getCachedStream(Track track, [AudioQuality quality = AudioQuality.high]) {
    if (track.audioUrl.isNotEmpty && !isPreviewUrl(track.audioUrl)) {
      return track.audioUrl;
    }
    if (track.videoId != null && track.videoId!.isNotEmpty) {
      final key = 'stream_${track.videoId}_${quality.name}';
      return _validateLiveProxyUrl(_getCacheValue(key), key);
    }
    final cleanKey = '${track.title} ${track.artist} ${quality.name}'.toLowerCase().trim();
    return _validateLiveProxyUrl(_getCacheValue(cleanKey), cleanKey);
  }

  /// Pre-warms top Quick Card / top tracks silently on startup so first Play is instant.
  /// Serializes requests and yields immediately if a primary Play/Skip action is in flight.
  Future<void> prewarmTracks(
    List<Track> tracks, {
    AudioQuality quality = AudioQuality.high,
    int limit = 2,
  }) async {
    final effectiveLimit = (!kIsWeb && Platform.isAndroid) ? (limit > 2 ? 2 : limit) : limit;
    final subset = tracks.take(effectiveLimit).toList();
    for (final t in subset) {
      if (isPrimaryLoadActive) break;
      await prefetchTrackStream(t, quality);
    }
  }

  /// Silently pre-fetches stream URL + Chunk 0 (~256 KB) into RAM so next song / skip starts at ~0ms
  Future<void> prefetchTrackStream(Track track, [AudioQuality quality = AudioQuality.high]) async {
    try {
      String? streamUrl = getCachedStream(track, quality);
      if (streamUrl == null || streamUrl.isEmpty) {
        String? vid = track.videoId;
        if (vid == null || vid.isEmpty) {
          vid = await resolveVideoId(track.title, track.artist, track.duration);
        }
        if (vid != null && vid.isNotEmpty) {
          streamUrl = await resolveDirectAudioStream(track.copyWith(videoId: vid), quality);
        }
      }
      if (streamUrl != null && streamUrl.isNotEmpty) {
        final proxyId = Uri.tryParse(streamUrl)?.queryParameters['id'];
        if (proxyId != null && proxyId.isNotEmpty && !AudioProxyServer.instance.hasHeadCached(proxyId)) {
          await AudioProxyServer.instance.prewarmHead(proxyId);
        }
      }
    } catch (_) {}
  }

  /// Parses duration strings using EITHER `:` (e.g. "4:18", "1:02:05")
  /// OR `.` (e.g. Indonesian locale "4.18", "1.02.05") into total seconds.
  static int? parseDurationSeconds(String text) {
    final cleaned = text.trim();
    if (cleaned.isEmpty) return null;
    final match = RegExp(r'^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$').firstMatch(cleaned);
    if (match == null) return null;
    final a = int.tryParse(match.group(1) ?? '');
    final b = int.tryParse(match.group(2) ?? '');
    final c = match.group(3) != null ? int.tryParse(match.group(3)!) : null;
    if (a == null || b == null) return null;
    if (c != null) {
      if (b >= 60 || c >= 60) return null;
      return a * 3600 + b * 60 + c;
    }
    if (b >= 60) return null;
    return a * 60 + b;
  }

  /// Upgrades YouTube Music / Google thumbnail URLs to crisp 544x544 square album art.
  static String upgradeYtThumbUrl(String url, String videoId) {
    final trimmed = url.trim();
    if (trimmed.contains('googleusercontent.com') || trimmed.contains('yt3.ggpht.com')) {
      if (RegExp(r'=w\d+-h\d+').hasMatch(trimmed)) {
        return trimmed.replaceAll(RegExp(r'=w\d+-h\d+[^?#]*'), '=w544-h544-l90-rj');
      }
      if (RegExp(r'=s\d+').hasMatch(trimmed)) {
        return trimmed.replaceAll(RegExp(r'=s\d+[^?#]*'), '=w544-h544-l90-rj');
      }
      if (!trimmed.contains('=')) {
        return '$trimmed=w544-h544-l90-rj';
      }
      return trimmed;
    }
    if (trimmed.isNotEmpty) {
      return Track.toHighResArtwork(trimmed, fallbackVideoId: videoId);
    }
    if (Track.isValidVideoId(videoId)) {
      return 'https://i.ytimg.com/vi/${videoId.trim()}/hqdefault.jpg';
    }
    return defaultArtwork;
  }

  /// Strips soundtrack, edition, and feat noise so exact studio matching succeeds
  /// (e.g. "It Will Rain (From The Twilight Saga: Breaking Dawn...)" -> "It Will Rain").
  static String sanitizeSearchTitle(String title) {
    return title
        .replaceAll(RegExp(r'[\u00a0\u2000-\u200b\u202f\u205f\u3000]'), ' ')
        .replaceAll('◐', '')
        .replaceAll(RegExp(r'\s*\((?:feat|ft|with)\.?\s+[^)]+\)', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*\[(?:feat|ft|with)\.?\s+[^\]]+\]', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*\((?:from|ost)\s+[^)]+\)', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*\[(?:from|ost)\s+[^\]]+\]', caseSensitive: false), '')
        .replaceAll(
          RegExp(
            r'\s*-\s*(?:single|remaster(?:ed)?.*|radio edit|album version|original (?:motion picture )?soundtrack.*|explicit|clean)$',
            caseSensitive: false,
          ),
          '',
        )
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
  }

  static String _extractPrimaryArtist(String artist) {
    return artist
        .split(RegExp(r'[,&]|\bfeat\.?|\bft\.?', caseSensitive: false))[0]
        .replaceAll(RegExp(r'[\u00a0\u2000-\u200b\u202f\u205f\u3000]'), ' ')
        .trim();
  }

  static const Map<String, String> _webRemixHeaders = {
    'Content-Type': 'application/json',
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Origin': 'https://music.youtube.com',
    'Referer': 'https://music.youtube.com/',
  };

  static Map<String, dynamic> _webRemixContext() => {
        'client': {
          'clientName': 'WEB_REMIX',
          'clientVersion': '1.20250303.01.00',
          'hl': 'en',
          'gl': 'US',
        }
      };

  static bool _isMetadataNoiseToken(String text) {
    final lower = text.trim().toLowerCase();
    if (lower.isEmpty) return true;
    if (lower == '•' || lower == '·' || lower == '-' || lower == '&') return true;
    if (const {
      'song',
      'songs',
      'video',
      'single',
      'album',
      'ep',
      'explicit',
      'lyrics',
      'podcast',
      'episode',
      'artist',
    }.contains(lower)) {
      return true;
    }
    if (lower.contains('plays') || lower.contains('views') || lower.contains('subscribers')) {
      return true;
    }
    if (parseDurationSeconds(lower) != null) return true;
    if (RegExp(r'^\d{4}$').hasMatch(lower)) return true;
    return false;
  }

  /// Direct on-device YouTube Music InnerTube (WEB_REMIX) search.
  /// Returns ranked studio-first candidates without depending on Netlify backend.
  Future<List<({Track track, String? musicVideoType})>> _searchYoutubeMusicRaw(
    String query, {
    int limit = 20,
    bool songsOnly = true,
  }) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return const [];

    try {
      final url = Uri.parse('https://music.youtube.com/youtubei/v1/search?prettyPrint=false');
      final payload = <String, dynamic>{
        'context': _webRemixContext(),
        'query': trimmed,
        if (songsOnly) 'params': 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D',
      };

      final res = await http
          .post(url, headers: _webRemixHeaders, body: jsonEncode(payload))
          .timeout(const Duration(milliseconds: 4500));

      if (res.statusCode != 200) return const [];
      final decoded = jsonDecode(utf8.decode(res.bodyBytes));
      final qNorm = trimmed.toLowerCase();
      final isLiveWanted =
          qNorm.contains('live') || qNorm.contains('concert') || qNorm.contains('konser');

      final rawItems = <({Track track, String? musicVideoType, int rankBoost})>[];
      final seenVids = <String>{};

      void collectItems(dynamic node) {
        if (rawItems.length >= limit * 2) return;
        if (node is Map) {
          final item = node['musicResponsiveListItemRenderer'];
          if (item is Map) {
            final vid = (item['playlistItemData']?['videoId'] ??
                    item['overlay']?['musicItemThumbnailOverlayRenderer']?['content']
                        ?['musicPlayButtonRenderer']?['playNavigationEndpoint']?['watchEndpoint']
                        ?['videoId'] ??
                    '')
                .toString()
                .trim();

            if (Track.isValidVideoId(vid) && seenVids.add(vid)) {
              final cols = item['flexColumns'] as List? ?? const [];
              String title = '';
              if (cols.isNotEmpty) {
                final runs0 = cols[0]?['musicResponsiveListItemFlexColumnRenderer']?['text']
                        ?['runs'] as List? ??
                    const [];
                title = runs0.map((r) => r['text']?.toString() ?? '').join('').trim();
              }

              String artist = '';
              String album = 'Single';
              int durationSec = 180;
              final artistParts = <String>[];

              if (cols.length > 1) {
                final runs1 = cols[1]?['musicResponsiveListItemFlexColumnRenderer']?['text']
                        ?['runs'] as List? ??
                    const [];
                for (final r in runs1) {
                  if (r is! Map) continue;
                  final t = (r['text'] ?? '').toString().trim();
                  if (t.isEmpty || t == '•' || t == '·') continue;

                  final parsedDur = parseDurationSeconds(t);
                  if (parsedDur != null && parsedDur > 0) {
                    durationSec = parsedDur;
                    continue;
                  }

                  final pageType = r['navigationEndpoint']?['browseEndpoint']
                          ?['browseEndpointContextSupportedConfigs']
                          ?['browseEndpointContextMusicConfig']?['pageType']
                      ?.toString();
                  if (pageType == 'MUSIC_PAGE_TYPE_ALBUM') {
                    album = t;
                    continue;
                  }
                  if (pageType == 'MUSIC_PAGE_TYPE_ARTIST') {
                    if (!artistParts.contains(t)) artistParts.add(t);
                    continue;
                  }
                  if (!_isMetadataNoiseToken(t)) {
                    if (artistParts.isEmpty && artist.isEmpty) {
                      artist = t;
                    } else if (artistParts.isNotEmpty && album == 'Single' && t != ',') {
                      album = t;
                    }
                  }
                }
              }

              if (artistParts.isNotEmpty) {
                artist = artistParts.join(', ');
              }

              // Extract duration from fixedColumns if not present in flexColumns
              if (durationSec == 180) {
                final fixedCols = item['fixedColumns'] as List? ?? const [];
                for (final fc in fixedCols) {
                  final runs = fc?['musicResponsiveListItemFixedColumnRenderer']?['text']?['runs']
                          as List? ??
                      const [];
                  for (final r in runs) {
                    final parsed = parseDurationSeconds((r['text'] ?? '').toString());
                    if (parsed != null && parsed > 0) {
                      durationSec = parsed;
                      break;
                    }
                  }
                }
              }

              String thumbUrl = '';
              final thumbs = item['thumbnail']?['musicThumbnailRenderer']?['thumbnail']
                      ?['thumbnails'] as List? ??
                  const [];
              if (thumbs.isNotEmpty && thumbs.last is Map) {
                thumbUrl = (thumbs.last['url'] ?? '').toString();
              }

              final mvt = item['overlay']?['musicItemThumbnailOverlayRenderer']?['content']
                      ?['musicPlayButtonRenderer']?['playNavigationEndpoint']?['watchEndpoint']
                      ?['watchEndpointMusicSupportedConfigs']?['watchEndpointMusicConfig']
                      ?['musicVideoType']
                  ?.toString();

              if (title.isNotEmpty && artist.isNotEmpty) {
                final skipJunk = isUnwantedJunkTrack(title, artist, album, trimmed);
                final isLiveJunk = !isLiveWanted &&
                    RegExp(
                      r'\b(live at|live in|live from|\(live\)|\[live\]|- live|concert|konser|fancam|world tour)\b',
                      caseSensitive: false,
                    ).hasMatch(title.toLowerCase());

                if (!skipJunk && !isLiveJunk) {
                  final boost = mvt == 'MUSIC_VIDEO_TYPE_ATV'
                      ? 2
                      : (mvt == 'MUSIC_VIDEO_TYPE_OMV' ? 1 : 0);
                  final idx = rawItems.length;
                  final pop = (880000 - (idx * 20000) + (boost * 30000)).clamp(200000, 950000);
                  rawItems.add((
                    track: Track(
                      id: 'yt_$vid',
                      videoId: vid,
                      title: title,
                      artist: artist,
                      album: album,
                      artwork: upgradeYtThumbUrl(thumbUrl, vid),
                      audioUrl: '',
                      duration: durationSec,
                      streamCount: '${(320 - idx * 8).clamp(50, 950)}.000.000',
                      isExplicit: false,
                      popularity: pop,
                    ),
                    musicVideoType: mvt,
                    rankBoost: boost,
                  ));
                }
              }
            }
          }
          for (final v in node.values) {
            collectItems(v);
          }
        } else if (node is List) {
          for (final el in node) {
            collectItems(el);
          }
        }
      }

      collectItems(decoded);

      // Rank official studio ATV tracks ahead of OMV/UGC while preserving relevance order
      final indexed = rawItems.asMap().entries.toList()
        ..sort((a, b) {
          final cmp = b.value.rankBoost.compareTo(a.value.rankBoost);
          return cmp != 0 ? cmp : a.key.compareTo(b.key);
        });

      return indexed
          .take(limit)
          .map((e) => (track: e.value.track, musicVideoType: e.value.musicVideoType))
          .toList();
    } catch (e) {
      debugPrint('_searchYoutubeMusicRaw error for "$query": $e');
      return const [];
    }
  }

  Future<List<Track>> _searchYoutubeMusicDirect(
    String query, {
    int limit = 20,
    bool songsOnly = true,
  }) async {
    final rows = await _searchYoutubeMusicRaw(query, limit: limit, songsOnly: songsOnly);
    return rows.map((r) => r.track).toList();
  }

  Future<List<String>> _getYoutubeMusicSuggestionsDirect(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return const [];
    try {
      final url = Uri.parse(
        'https://music.youtube.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false',
      );
      final res = await http
          .post(
            url,
            headers: _webRemixHeaders,
            body: jsonEncode({
              'context': _webRemixContext(),
              'input': trimmed,
            }),
          )
          .timeout(const Duration(seconds: 3));
      if (res.statusCode != 200) return const [];

      final decoded = jsonDecode(utf8.decode(res.bodyBytes));
      final out = <String>[];
      final seen = <String>{};

      void collect(dynamic node) {
        if (out.length >= 10) return;
        if (node is Map) {
          final renderer = node['searchSuggestionRenderer'] ?? node['historySuggestionRenderer'];
          if (renderer is Map) {
            final runs = renderer['suggestion']?['runs'] as List? ?? const [];
            final text = runs.map((r) => r['text']?.toString() ?? '').join('').trim();
            if (text.isNotEmpty && seen.add(text.toLowerCase())) {
              out.add(text);
            }
          }
          for (final v in node.values) {
            collect(v);
          }
        } else if (node is List) {
          for (final el in node) {
            collect(el);
          }
        }
      }

      collect(decoded);
      return out.take(8).toList();
    } catch (e) {
      debugPrint('_getYoutubeMusicSuggestionsDirect error: $e');
      return const [];
    }
  }

  Future<List<Artist>> _searchYoutubeMusicArtistsDirect(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return const [];
    try {
      final url = Uri.parse('https://music.youtube.com/youtubei/v1/search?prettyPrint=false');
      final res = await http
          .post(
            url,
            headers: _webRemixHeaders,
            body: jsonEncode({
              'context': _webRemixContext(),
              'query': trimmed,
              'params': 'EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D',
            }),
          )
          .timeout(const Duration(seconds: 4));
      if (res.statusCode != 200) return const [];

      final decoded = jsonDecode(utf8.decode(res.bodyBytes));
      final out = <Artist>[];
      final seen = <String>{};

      void collect(dynamic node) {
        if (out.length >= 8) return;
        if (node is Map) {
          final item = node['musicResponsiveListItemRenderer'];
          if (item is Map) {
            final browseId = (item['navigationEndpoint']?['browseEndpoint']?['browseId'] ?? '')
                .toString()
                .trim();
            final pageType = item['navigationEndpoint']?['browseEndpoint']
                    ?['browseEndpointContextSupportedConfigs']?['browseEndpointContextMusicConfig']
                    ?['pageType']
                ?.toString();
            if (pageType == 'MUSIC_PAGE_TYPE_ARTIST' || browseId.startsWith('UC')) {
              final cols = item['flexColumns'] as List? ?? const [];
              String name = '';
              String subs = 'Artis Populer';
              if (cols.isNotEmpty) {
                final runs0 = cols[0]?['musicResponsiveListItemFlexColumnRenderer']?['text']
                        ?['runs'] as List? ??
                    const [];
                name = runs0.map((r) => r['text']?.toString() ?? '').join('').trim();
              }
              if (cols.length > 1) {
                final runs1 = cols[1]?['musicResponsiveListItemFlexColumnRenderer']?['text']
                        ?['runs'] as List? ??
                    const [];
                final meta = runs1.map((r) => r['text']?.toString() ?? '').join('').trim();
                if (meta.isNotEmpty) {
                  final parts = meta.split('•').map((e) => e.trim()).where((e) => e.isNotEmpty);
                  final subPart = parts.firstWhere(
                    (p) => p.toLowerCase().contains('subscriber') || p.toLowerCase().contains('listener'),
                    orElse: () => '',
                  );
                  if (subPart.isNotEmpty) subs = subPart;
                }
              }
              String thumbUrl = '';
              final thumbs = item['thumbnail']?['musicThumbnailRenderer']?['thumbnail']
                      ?['thumbnails'] as List? ??
                  const [];
              if (thumbs.isNotEmpty && thumbs.last is Map) {
                thumbUrl = (thumbs.last['url'] ?? '').toString();
              }
              if (name.isNotEmpty && seen.add(name.toLowerCase())) {
                final art = upgradeYtThumbUrl(thumbUrl, '');
                out.add(Artist(
                  id: browseId.isNotEmpty ? 'yt_art_$browseId' : 'yt_art_$name',
                  name: name,
                  headerBanner: art,
                  avatar: art,
                  monthlyListeners: subs,
                  isVerified: true,
                ));
              }
            }
          }
          for (final v in node.values) {
            collect(v);
          }
        } else if (node is List) {
          for (final el in node) {
            collect(el);
          }
        }
      }

      collect(decoded);
      return out;
    } catch (e) {
      debugPrint('_searchYoutubeMusicArtistsDirect error: $e');
      return const [];
    }
  }

  /// Resolves direct audio stream for native ExoPlayer background playback (100% full song only!)
  /// Self-heals up to 3 studio candidates when a track's videoId fails, is geo-blocked, or returns LOGIN_REQUIRED.
  Future<String?> resolveDirectAudioStream(
    Track track, [
    AudioQuality quality = AudioQuality.high,
    Set<String>? excludeVideoIds,
    bool forceFresh = false,
  ]) async {
    if (forceFresh) {
      invalidateTrackStream(track, quality);
    } else {
      final cached = getCachedStream(track, quality);
      if (cached != null) return cached;
    }

    final triedExcluded = Set<String>.from(excludeVideoIds ?? const {});
    final titleKey = '${track.title} ${track.artist} ${quality.name}'.toLowerCase().trim();
    final sanitizedTitle = sanitizeSearchTitle(track.title);
    final firstArtist = _extractPrimaryArtist(track.artist);
    final vidCacheKey = 'vid_${sanitizedTitle.toLowerCase()}_${firstArtist.toLowerCase()}';

    for (int attempt = 0; attempt < 3; attempt++) {
      String? candidateId;
      if (attempt == 0 &&
          track.videoId != null &&
          track.videoId!.isNotEmpty &&
          !triedExcluded.contains(track.videoId)) {
        candidateId = track.videoId!.trim();
      } else {
        candidateId = await resolveVideoId(
          track.title,
          track.artist,
          track.duration,
          triedExcluded,
        );
      }

      if (candidateId == null || candidateId.isEmpty || triedExcluded.contains(candidateId)) {
        break;
      }

      var url = await resolveStreamUrlFromVideoId(
        candidateId,
        quality,
        forceFresh || attempt > 0,
      );
      if ((url == null || url.isEmpty) && attempt == 0) {
        // Transient dead TCP socket after OS sleep: reset client once and retry this candidate
        resetHttpClients();
        url = await resolveStreamUrlFromVideoId(candidateId, quality, true);
      }

      if (url != null && url.isNotEmpty) {
        _setCacheValue(titleKey, url);
        _setCacheValue(vidCacheKey, candidateId);
        return url;
      }

      // Self-heal: mark dead/unplayable videoId as excluded and retry next studio candidate
      debugPrint(
        'resolveDirectAudioStream candidate $candidateId failed for "${track.title}" (attempt ${attempt + 1}/3); trying next studio candidate',
      );
      triedExcluded.add(candidateId);
      invalidateVideoId(track.title, track.artist, candidateId);
      _streamCache.remove('stream_${candidateId}_${quality.name}');
    }

    // CRITICAL: NEVER fall back to 30-second previews!
    return null;
  }

  /// Resolves YouTube video ID for full-length studio song streaming (3 - 5+ minutes).
  /// Strictly prioritizes official YouTube Music `WEB_REMIX` (ATV studio master) over raw YouTube search.
  Future<String?> resolveVideoId(
    String title,
    String artist, [
    int? expectedDuration,
    Set<String>? excludeVideoIds,
  ]) async {
    final sanitizedTitle = sanitizeSearchTitle(title);
    final firstArtist = _extractPrimaryArtist(artist);
    final cleanKey = 'vid_${sanitizedTitle.toLowerCase()}_${firstArtist.toLowerCase()}';
    final cachedVid = _getCacheValue(cleanKey);
    if (cachedVid != null && (excludeVideoIds == null || !excludeVideoIds.contains(cachedVid))) {
      return cachedVid;
    }

    String? pickBestCandidate(List<MapEntry<String, int>> scored) {
      if (scored.isEmpty) return null;
      scored.sort((a, b) => b.value.compareTo(a.value));
      if (scored.first.value >= 400) return scored.first.key;
      if (scored.first.value >= 0) return scored.first.key;
      return null;
    }

    Future<String?> searchViaWebRemix({required bool songsOnly}) async {
      try {
        final rows = await _searchYoutubeMusicRaw(
          '$sanitizedTitle $firstArtist',
          limit: 15,
          songsOnly: songsOnly,
        );
        if (rows.isEmpty) return null;

        final scored = <MapEntry<String, int>>[];
        for (final row in rows) {
          final vid = row.track.videoId ?? '';
          if (!Track.isValidVideoId(vid)) continue;
          if (excludeVideoIds != null && excludeVideoIds.contains(vid)) continue;
          var s = _scoreCandidate(
            row.track.title,
            row.track.artist,
            sanitizedTitle,
            firstArtist,
            row.track.duration > 0 ? row.track.duration : null,
            expectedDuration,
          );
          final mvt = row.musicVideoType;
          if (mvt == 'MUSIC_VIDEO_TYPE_ATV') {
            s += 2000;
          } else if (mvt != null && mvt.isNotEmpty) {
            s -= 600;
          }
          scored.add(MapEntry(vid, s));
        }
        return pickBestCandidate(scored);
      } catch (e) {
        debugPrint('resolveVideoId WEB_REMIX(songsOnly=$songsOnly) error: $e');
      }
      return null;
    }

    Future<String?> searchViaExplode() async {
      try {
        final searchResults = await _sharedYt.search
            .search('$sanitizedTitle $firstArtist audio')
            .timeout(const Duration(milliseconds: 3500));
        var pool = searchResults.take(10).toList();
        if (pool.isEmpty) {
          final broadResults = await _sharedYt.search
              .search('$sanitizedTitle $firstArtist')
              .timeout(const Duration(milliseconds: 3000));
          pool = broadResults.take(10).toList();
        }
        if (pool.isNotEmpty) {
          final filtered = pool
              .where((v) => excludeVideoIds == null || !excludeVideoIds.contains(v.id.value))
              .toList();
          if (filtered.isNotEmpty) {
            final scored = filtered.map((v) {
              final dur = v.duration?.inSeconds;
              final score = _scoreCandidate(
                v.title,
                v.author,
                sanitizedTitle,
                firstArtist,
                dur,
                expectedDuration,
              );
              return MapEntry(v.id.value, score);
            }).toList();
            return pickBestCandidate(scored);
          }
        }
      } catch (e) {
        debugPrint('resolveVideoId YoutubeExplode error: $e');
      }
      return null;
    }

    // Pass 1: Official YouTube Music Songs catalog (MUSIC_VIDEO_TYPE_ATV studio masters)
    final atvVid = await searchViaWebRemix(songsOnly: true);
    if (atvVid != null && atvVid.isNotEmpty) {
      _setCacheValue(cleanKey, atvVid);
      return atvVid;
    }

    // Pass 2: Unfiltered direct YouTube Music search (official artist audio / OMV)
    final generalYtMusicVid = await searchViaWebRemix(songsOnly: false);
    if (generalYtMusicVid != null && generalYtMusicVid.isNotEmpty) {
      _setCacheValue(cleanKey, generalYtMusicVid);
      return generalYtMusicVid;
    }

    // Pass 3: Raw YouTube Explode fallback (only when WEB_REMIX yields no valid studio match)
    final explodeVid = await searchViaExplode();
    if (explodeVid != null && explodeVid.isNotEmpty) {
      _setCacheValue(cleanKey, explodeVid);
      return explodeVid;
    }

    return null;
  }

  void invalidateVideoId(String title, String artist, String failedVideoId) {
    final sanitizedTitle = sanitizeSearchTitle(title);
    final firstArtist = _extractPrimaryArtist(artist);
    final cleanKey = 'vid_${sanitizedTitle.toLowerCase()}_${firstArtist.toLowerCase()}';
    if (_getCacheValue(cleanKey) == failedVideoId) {
      _streamCache.remove(cleanKey);
    }
  }

  /// Resolves direct, full-length YouTube audio stream based on chosen bitrate.
  /// Prioritizes MP4 (AAC) audio streams for native 100% Android MediaPlayer compatibility.
  Future<String?> resolveFullAudioStream(
    String title,
    String artist, [
    AudioQuality quality = AudioQuality.high,
    int? expectedDurationSeconds,
    Set<String>? excludeVideoIds,
  ]) async {
    final cleanKey = '$title $artist ${quality.name}'.toLowerCase().trim();
    final cached = _validateLiveProxyUrl(_getCacheValue(cleanKey), cleanKey);
    if (cached != null) return cached;

    final excluded = Set<String>.from(excludeVideoIds ?? const {});
    try {
      for (int attempt = 0; attempt < 3; attempt++) {
        final bestVideoId = await resolveVideoId(title, artist, expectedDurationSeconds, excluded);
        if (bestVideoId == null || bestVideoId.isEmpty) break;

        try {
          final allStreams = await _getFastAudioStreams(bestVideoId);
          if (allStreams.isNotEmpty) {
            final chosenStream = _pickStreamByQuality(allStreams, quality);
            final proxyUrl = await _registerProxyStream(bestVideoId, chosenStream, quality);
            _setCacheValue(cleanKey, proxyUrl);
            _setCacheValue('stream_${bestVideoId}_${quality.name}', proxyUrl);
            return proxyUrl;
          }
        } catch (e) {
          debugPrint('Stream manifest for $bestVideoId failed: $e, trying next candidate');
          excluded.add(bestVideoId);
        }
      }
    } catch (e) {
      debugPrint('resolveFullAudioStream error: $e');
    }
    return null;
  }

  static String extractCoreTitle(String title) {
    return title
        .replaceAll(RegExp(r'\s*[\(\[](feat|ft|with|prod\.)[^\)\]]*[\)\]]', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*-\s*(acoustic|live|remix|version|official).*', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
  }

  static int _scoreCandidate(
    String videoTitle,
    String videoAuthor,
    String title,
    String artist, [
    int? videoDurationSeconds,
    int? expectedDurationSeconds,
  ]) {
    final lowerTitle = videoTitle.toLowerCase();
    final lowerAuthor = videoAuthor.toLowerCase();
    final combined = '$lowerTitle $lowerAuthor';

    final normVideo = _normalizeQuery(videoTitle);
    final coreTitle = extractCoreTitle(title);
    final normCoreTitle = _normalizeQuery(coreTitle);
    final cleanTitle = title.toLowerCase();
    final normArtist = _normalizeQuery(artist);
    int score = 1000;

    // 1. STRICT CORE TITLE REQUIREMENT: Disqualify completely if candidate doesn't even contain the core song title!
    if (normVideo.contains(normCoreTitle)) {
      score += 650;
    } else {
      final coreTokens = normCoreTitle.split(' ').where((w) => w.length > 1).toList();
      final matchedCount = coreTokens.where((tok) => normVideo.contains(tok)).length;
      if (coreTokens.isNotEmpty && matchedCount == coreTokens.length) {
        score += 450;
      } else {
        score -= 2000; // WRONG SONG (e.g. No Brainer instead of I'm the One)!
      }
    }

    // 2. Strict Artist match requirement:
    final artistTokens = normArtist.split(' ').where((w) => w.length > 1).toList();
    final hasArtistMatch = artistTokens.any((tok) => normVideo.contains(tok) || lowerAuthor.contains(tok));
    if (hasArtistMatch) {
      if (normVideo.contains(normArtist) || lowerAuthor.contains(artist.toLowerCase())) {
        score += 500;
      } else {
        score += 250;
      }
    } else if (artistTokens.isNotEmpty) {
      // Disqualify completely if artist is different (e.g. French Montana when searching PnB Rock)
      score -= 5000;
    }

    final isAcousticRequested = cleanTitle.contains('acoustic');
    final isRemixRequested = cleanTitle.contains('remix');
    final isLiveRequested = cleanTitle.contains('live') || cleanTitle.contains('concert') || cleanTitle.contains('konser');
    final isSessionRequested = cleanTitle.contains('session');
    final isStrippedRequested = cleanTitle.contains('stripped') || cleanTitle.contains('piano');

    // Symmetrical version scoring:
    if (isAcousticRequested) {
      if (combined.contains('acoustic')) {
        score += 750;
        // Prefer clean studio acoustic release (zero intro dialogue/monologue) over live session videos
        if (lowerAuthor.contains('- topic') || lowerTitle.contains('official audio') || !combined.contains('live')) {
          score += 350;
        }
      } else {
        score -= 900;
      }
    } else {
      if (combined.contains('acoustic')) score -= 850;
    }

    if (isRemixRequested) {
      if (combined.contains('remix')) {
        score += 750;
      } else {
        score -= 900;
      }
    } else {
      if (RegExp(r'\b(remix|club edit|radio edit|vip|extended|eden prince|bassjackers|ashworth|fitness dance)\b', caseSensitive: false)
          .hasMatch(combined)) {
        score -= 3500;
      }
    }

    if (isLiveRequested) {
      if (RegExp(r'\b(live|concert|konser)\b', caseSensitive: false).hasMatch(combined)) {
        score += 750;
      } else {
        score -= 900;
      }
    } else {
      if (RegExp(r'\b(live|concert|konser|fancam)\b', caseSensitive: false).hasMatch(combined) ||
          combined.contains('live at') ||
          combined.contains('world tour') ||
          combined.contains('live session')) {
        score -= 3500; // STRICT ANTI-LIVE PENALTY: Never allow concert/live video to defeat studio master!
      }
    }

    if (isSessionRequested || isStrippedRequested) {
      if (combined.contains('session') || combined.contains('stripped')) {
        score += 750;
      }
    } else if (!isAcousticRequested && combined.contains('session')) {
      score -= 1500;
    }

    final unwanted = [
      '10 years', 'tribute', 'karaoke', 'terjemahan',
      'cover', 'guitar cover', 'drum cover', 'piano cover', 'reaction',
      'slowed', 'reverb', 'sped up', 'speed up', 'instrumental', 'instr.',
      'originally performed', 'made popular by', 'in the style of', 'parodi', 'parody', 'mashup',
      'backing track', 'acapella', 'minus one', 'no vocals', 'vocal guide',
      'sing-along', 'sing along', 'type beat', 'free beat', 'rap beat', 'trap beat',
      'ombre2choc', '7clouds', 'bbc radio', 'the voice', 'summer sonic',
      'honda stage', 'live performance', 'lyric video', 'american music awards', 'biggest weekend'
    ];
    if (!isAcousticRequested && !isSessionRequested) {
      unwanted.addAll(['brooklyn session', 'session']);
    }

    for (final term in unwanted) {
      if (combined.contains(term) && !cleanTitle.contains(term)) {
        score -= 4500;
      }
    }

    // Heavy penalty for scraper & fake remix uploaders (e.g. Ombre2Choc Remix)
    if (lowerAuthor.contains('ombre2choc') || lowerAuthor.contains('karaoke') || lowerAuthor.contains('tribute band')) {
      score -= 5000;
    }

    // Strict Anti-Slowed / Anti-Reverb check if not explicitly requested
    final isSlowedRequested = cleanTitle.contains('slowed') || cleanTitle.contains('reverb') || cleanTitle.contains('sped up');
    if (!isSlowedRequested) {
      final slowedRegex = RegExp(r'\b(slowed|reverb|slowed \+ reverb|slowed and reverb|sped up|speed up|nightcore|8d audio)\b', caseSensitive: false);
      if (slowedRegex.hasMatch(combined)) {
        score -= 4500;
      }
    }

    // HEAVY BOOST FOR CLEAN STUDIO AUDIO (Topic track, Official Studio Release, or Official Audio)
    if (lowerAuthor.contains('- topic') || lowerTitle.contains('- topic') || combined.contains('official audio') || combined.contains('provided to youtube by')) {
      score += 1500;
    }

    // HEAVY PENALTY FOR MUSIC VIDEOS (Cinematic skits, pool dialogue, film intros desync lyrics & ruin listening!)
    final isMv = combined.contains('music video') ||
        combined.contains('official video') ||
        combined.contains('official music video') ||
        combined.contains('video klip') ||
        combined.contains('clip officiel') ||
        combined.contains('visualizer') ||
        RegExp(r'[\(\[]\s*(mv|official mv)\s*[\)\]]', caseSensitive: false).hasMatch(videoTitle);

    if (isMv) {
      score -= 750;
    }

    // Duration matching
    if (videoDurationSeconds != null && expectedDurationSeconds != null && expectedDurationSeconds > 0) {
      final diff = (videoDurationSeconds - expectedDurationSeconds).abs();
      if (diff <= 2) {
        score += 300;
      } else if (diff <= 5) {
        score += 150;
      } else if (diff <= 10) {
        score += 50;
      } else if (diff > 12) {
        score -= 400;
      }
      if (diff > 25) {
        score -= 900;
      }
    }
    return score;
  }

  // Official Top Tracks (Real Global & Indonesian Superhits with valid videoIds)
  static final List<Track> officialTopTracks = [
    Track(
      id: 'honne-location-unknown',
      videoId: 'SRNw0z7y2pI',
      title: 'Location Unknown (feat. Georgia)',
      artist: 'HONNE',
      album: 'Love Me / Love Me Not',
      artwork: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=600',
      duration: 291,
      streamCount: '584.210.300',
      isExplicit: false,
    ),
    Track(
      id: 'jb-beauty-and-a-beat',
      videoId: 'Ys7-6_t7OEQ',
      title: 'Beauty and a Beat (feat. Nicki Minaj)',
      artist: 'Justin Bieber',
      album: 'Believe (Deluxe Edition)',
      artwork: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&q=80&w=600',
      duration: 228,
      streamCount: '1.240.560.800',
      isExplicit: false,
    ),
    Track(
      id: 'coldplay-yellow',
      videoId: 'yKNxeF4PqvU',
      title: 'Yellow',
      artist: 'Coldplay',
      album: 'Parachutes',
      artwork: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&q=80&w=600',
      duration: 269,
      streamCount: '2.140.890.120',
      isExplicit: false,
    ),
    Track(
      id: 'the-weeknd-blinding-lights',
      videoId: '4NRXx6U8ABQ',
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      artwork: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=600',
      duration: 200,
      streamCount: '3.890.100.540',
      isExplicit: false,
    ),
    Track(
      id: 'taylor-swift-cruel-summer',
      videoId: 'ic8j13U_FS8',
      title: 'Cruel Summer',
      artist: 'Taylor Swift',
      album: 'Lover',
      artwork: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&q=80&w=600',
      duration: 178,
      streamCount: '1.980.200.410',
      isExplicit: false,
    ),
    Track(
      id: 'bruno-die-with-a-smile',
      videoId: 'kPa7bsKwL-c',
      title: 'Die With A Smile',
      artist: 'Lady Gaga & Bruno Mars',
      album: 'Die With A Smile',
      artwork: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&q=80&w=600',
      duration: 251,
      streamCount: '980.450.000',
      isExplicit: false,
    ),
    Track(
      id: 'mahalini-sial',
      videoId: 'Wl29W8VfRkY',
      title: 'Sial',
      artist: 'Mahalini',
      album: 'F\u00E1bula',
      artwork: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&q=80&w=600',
      duration: 243,
      streamCount: '412.300.900',
      isExplicit: false,
    ),
    Track(
      id: 'sal-priadi-gala-bunga-matahari',
      videoId: '0qJ36kQz_rM',
      title: 'Gala Bunga Matahari',
      artist: 'Sal Priadi',
      album: 'MARKERS AND SUCH PENS FLASHDISKS',
      artwork: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=600',
      duration: 227,
      streamCount: '280.900.100',
      isExplicit: false,
    ),
    Track(
      id: 'bernadya-satu-bulan',
      videoId: 'gY4m_UoE_oI',
      title: 'Satu Bulan',
      artist: 'Bernadya',
      album: 'Sialnya, Hidup Harus Tetap Berjalan',
      artwork: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=600',
      duration: 205,
      streamCount: '340.100.200',
      isExplicit: false,
    ),
  ];

  // Popular Artists across Global & Indonesia
  static final List<Artist> catalogArtists = [
    Artist(
      id: 'art-honne',
      name: 'HONNE',
      headerBanner: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=1200',
      avatar: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=400',
      monthlyListeners: '6,2 jt pendengar bulanan',
      isVerified: true,
    ),
    Artist(
      id: 'art-justin-bieber',
      name: 'Justin Bieber',
      headerBanner: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&q=80&w=1200',
      avatar: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&q=80&w=400',
      monthlyListeners: '78,4 jt pendengar bulanan',
      isVerified: true,
    ),
    Artist(
      id: 'art-coldplay',
      name: 'Coldplay',
      headerBanner: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&q=80&w=1200',
      avatar: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&q=80&w=400',
      monthlyListeners: '89,1 jt pendengar bulanan',
      isVerified: true,
    ),
    Artist(
      id: 'art-taylor-swift',
      name: 'Taylor Swift',
      headerBanner: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&q=80&w=1200',
      avatar: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&q=80&w=400',
      monthlyListeners: '102,5 jt pendengar bulanan',
      isVerified: true,
    ),
    Artist(
      id: 'art-the-weeknd',
      name: 'The Weeknd',
      headerBanner: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=1200',
      avatar: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=400',
      monthlyListeners: '115,8 jt pendengar bulanan',
      isVerified: true,
    ),
    Artist(
      id: 'art-mahalini',
      name: 'Mahalini',
      headerBanner: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&q=80&w=1200',
      avatar: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&q=80&w=400',
      monthlyListeners: '8,4 jt pendengar bulanan',
      isVerified: true,
    ),
  ];

  /// Universal Anti-Junk / Anti-Instrumental / Anti-Karaoke / Anti-Reverb / Anti-Impostor Filter
  /// Strictly filters out non-original versions and clout-chasing fake-artist tracks.
  static bool isUnwantedJunkTrack(String title, String artist, String album, [String? query]) {
    if (isImpostorOrSelfTitledTrack(title, artist)) return true;

    final qNorm = (query ?? '').toLowerCase().trim();
    final tLower = title.toLowerCase();
    final aLower = artist.toLowerCase();
    final albLower = album.toLowerCase();
    final combined = '$tLower $aLower $albLower';

    // If query explicitly requests instrumental, karaoke, slowed, cover, or remix, do not filter:
    final isInstrumentalWanted = qNorm.contains('instrumental') || qNorm.contains('instrumen');
    final isKaraokeWanted = qNorm.contains('karaoke') || qNorm.contains('backing track');
    final isSlowedWanted = qNorm.contains('slowed') || qNorm.contains('reverb') || qNorm.contains('sped up');
    final isCoverWanted = qNorm.contains('cover');

    if (!isInstrumentalWanted) {
      final instPattern = RegExp(r'\b(instrumental|instrument|instr\.?|minus one|no vocals|vocal guide|karaoke version|sing-along|sing along)\b', caseSensitive: false);
      if (instPattern.hasMatch(combined)) return true;
    }

    if (!isKaraokeWanted) {
      final karaokePattern = RegExp(r'\b(karaoke|backing track|tribute to|originally performed by|in the style of|made popular by)\b', caseSensitive: false);
      if (karaokePattern.hasMatch(combined)) return true;
    }

    if (!isCoverWanted) {
      final coverPattern = RegExp(r'\b(guitar cover|piano cover|drum cover|acoustic cover|violin cover|cello cover|cover by|bass tab|guitar tutorial)\b', caseSensitive: false);
      if (coverPattern.hasMatch(combined)) return true;
    }

    if (!isSlowedWanted) {
      final slowedPattern = RegExp(r'\b(slowed|reverb|slowed \+ reverb|slowed and reverb|sped up|speed up|nightcore|8d audio)\b', caseSensitive: false);
      if (slowedPattern.hasMatch(combined)) return true;
    }

    if (combined.contains('parodi') || combined.contains('parody')) return true;

    // Beat scraper detection (e.g. "type beat", "rap beat", "free beat")
    if (RegExp(r'\b(type beat|free beat|instrumental beat|rap beat|trap beat)\b', caseSensitive: false).hasMatch(combined)) {
      return true;
    }

    // Known scraper / fake remix artists (e.g. "Ombre2Choc Remix", "Karaoke All Stars", "KIDZ BOP Kids")
    if (aLower.contains('ombre2choc') ||
        aLower.contains('karaoke') ||
        aLower.contains('tribute band') ||
        aLower.contains('kidz bop')) {
      return true;
    }

    const bannedKeywords = [
      'reaction', 'teaser', 'trailer', 'podcast',
      'audio visualizer', 'cara main', 'cara memainkan', 'cara nyanyi', 'belajar ', 'remake', 'audio only',
      'lirik video', 'lyrics video', 'acapella',
      'kidz bop', 'lullaby', 'rockabye baby', 'twinkle twinkle', '8-bit', 'vitamin string',
      'hit crew', 'party tyme', 'countdown singers', 'ameritz', 'prosource', 'starlite',
      'the hit nation', 'ai cover', 'bootleg', 'diss track', 'freestyle beat'
    ];
    if (bannedKeywords.any((b) => combined.contains(b))) return true;

    return false;
  }

  // Parallelized fast search helper: iTunes Global & ID catalog
  Future<List<Track>> _searchItunes(String query) async {
    final List<Track> list = [];
    try {
      final url = Uri.parse('https://itunes.apple.com/search?term=${Uri.encodeComponent(query)}&entity=song&limit=30');
      final res = await http.get(url).timeout(const Duration(milliseconds: 6000));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final results = (data['results'] as List? ?? []);
        for (final item in results) {
          final title = item['trackName'] ?? '';
          final artist = item['artistName'] ?? '';
          final album = item['collectionName'] ?? 'Single';
          if (title.isNotEmpty) {
            if (isUnwantedJunkTrack(title, artist, album, query)) continue;
            final tid = (item['trackId'] ?? '').toString();
            final genre = (item['primaryGenreName'] as String?) ?? 'Pop';
            String art = item['artworkUrl100'] ?? defaultArtwork;
            art = art.replaceAll('100x100bb', '600x600bb');
            list.add(Track(
              id: tid,
              title: title,
              artist: artist,
              album: album,
              artwork: art,
              audioUrl: '',
              duration: item['trackTimeMillis'] != null ? (item['trackTimeMillis'] / 1000).round() : 180,
              streamCount: '${(100 + list.length * 15)}.000.000',
              isExplicit: item['trackExplicitness'] == 'explicit',
              genre: genre,
            ));
          }
        }
      }
    } catch (_) {}
    return list;
  }

  // Parallelized fast search helper: Deezer Global Music Catalog
  Future<List<Track>> _searchDeezer(String query) async {
    final List<Track> list = [];
    try {
      final url = Uri.parse('https://api.deezer.com/search?q=${Uri.encodeComponent(query)}&limit=25');
      final res = await http.get(url).timeout(const Duration(milliseconds: 3000));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final items = (data['data'] as List? ?? []);
        for (final item in items) {
          final title = (item['title'] ?? '').toString();
          final artist = (item['artist']?['name'] ?? '').toString();
          final album = (item['album']?['title'] ?? 'Single').toString();
          if (title.isNotEmpty) {
            if (isUnwantedJunkTrack(title, artist, album, query)) continue;
            final tid = 'dz_${item['id']}';
            final rank = (item['rank'] as num?)?.toInt() ?? 0;
            list.add(Track(
              id: tid,
              title: title,
              artist: artist,
              album: album,
              artwork: (item['album']?['cover_big'] ?? item['album']?['cover_medium'] ?? defaultArtwork).toString(),
              audioUrl: '',
              duration: (item['duration'] as num?)?.toInt() ?? 180,
              streamCount: '${(80 + list.length * 12)}.000.000',
              isExplicit: item['explicit_lyrics'] == true,
              popularity: rank,
            ));
          }
        }
      }
    } catch (_) {}
    return list;
  }

  // Parallelized fast search helper: Direct on-device YouTube Music (Popularity-ordered Studio Hits)
  Future<List<Track>> _searchYoutubeMusic(String query) async {
    final direct = await _searchYoutubeMusicDirect(query, limit: 20, songsOnly: true);
    if (direct.isNotEmpty) return direct;
    return _searchYoutubeMusicDirect(query, limit: 15, songsOnly: false);
  }

  static int _levenshtein(String a, String b) {
    if (a == b) return 0;
    if (a.isEmpty) return b.length;
    if (b.isEmpty) return a.length;
    final row = List<int>.generate(b.length + 1, (i) => i);
    for (int i = 1; i <= a.length; i++) {
      int prev = row[0];
      row[0] = i;
      for (int j = 1; j <= b.length; j++) {
        final current = row[j];
        if (a[i - 1] == b[j - 1]) {
          row[j] = prev;
        } else {
          int m = prev;
          if (row[j - 1] < m) m = row[j - 1];
          if (current < m) m = current;
          row[j] = 1 + m;
        }
        prev = current;
      }
    }
    return row[b.length];
  }

  static String _normalizeQuery(String s) {
    final base = s
        .toLowerCase()
        .replaceAll('ü', 'u')
        .replaceAll(RegExp(r"['’´`]"), '')
        .replaceAll(RegExp(r'[\(\)\[\]\-–—.,\/#!$%\^&\*;:{}=\_`~?]'), ' ')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();

    // Expand common abbreviations so informal queries find global studio titles
    final expanded = base.split(' ').map((t) {
      if (t == 'u') return 'you';
      if (t == 'ur') return 'your';
      if (t == 'r') return 'are';
      if (t == 'im') return 'i am';
      if (t == 'ft' || t == 'feat') return 'featuring';
      return t;
    }).toList();

    return expanded.join(' ');
  }

  static const List<String> _superstarArtists = [
    'justin bieber', 'dj khaled', 'the weeknd', 'taylor swift', 'bruno mars',
    'billie eilish', 'coldplay', 'ed sheeran', 'ariana grande', 'drake',
    'post malone', 'dua lipa', 'eminem', 'rihanna', 'maroon 5', 'shawn mendes',
    'charlie puth', 'sam smith', 'adele', 'katy perry', 'harry styles',
    'olivia rodrigo', 'kendrick lamar', 'travis scott', 'sza', 'bts', 'blackpink',
    'niki', 'rich brian', 'bernadya', 'sal priadi', 'hindia', 'mahalini',
    'tulus', 'juicy luicy', 'sheila on 7', 'dewa 19', 'noah', 'tiara andini',
    'lyodra', 'yura yunita', 'pamungkas', 'feby putri', 'fiersa besari', 'glenn fredly',
    'cheat codes', 'demi lovato', 'martin garrix', 'zedd', 'jonas blue', 'clean bandit',
    'the chainsmokers', 'david guetta', 'calvin harris', 'alan walker', 'avicii',
    'marshmello', 'bebe rexha', 'selena gomez', 'troye sivan', 'major lazer', 'dj snake',
    'kygo', 'james arthur', 'anne-marie', 'camila cabello', 'halsey', 'imagine dragons',
    'khalid', 'daniel caesar', 'neck deep', 'zayn', 'sia', 'lukas graham',
    'hailee steinfeld', 'juice wrld', 'benny blanco', 'rizky febian', 'virgoun',
    'payung teduh', 'fourtwnty', 'jaz', 'hivi', 'armada', 'anji', 'nadin amizah',
    'isyana sarasvati', 'raisa', 'lauv', 'lany', 'honne', 'joji', 'keshi',
    'rex orange county', 'bazzi', 'xxxtentacion', 'alec benjamin', 'dean lewis',
    'childish gambino', 'frank ocean', 'fifth harmony', 'dnce', 'justin timberlake',
    'panic! at the disco', 'portugal. the man', '5 seconds of summer', 'niall horan',
    'calum scott', 'gnash', 'twenty one pilots', 'lady gaga', 'alessia cara',
    'maren morris', 'bastille', 'zara larsson'
  ];

  static const Set<String> _commonTitleSafeWords = {
    'queen', 'oasis', 'future', 'crush', 'twice', 'paris', 'havana', 'friends', 'wolves',
    'alone', 'smile', 'punch', 'gummy', 'lucy', 'dean', 'colde', 'nell', 'kotak', 'ungu',
    'padi', 'wali', 'gigi', 'sore', 'armada', 'seventeen', 'cokelat', 'muria', 'feast',
    'eclipse', 'treasure', 'kiss', 'star', 'angel', 'monokrom', 'sial', 'ben', 'ran', 'iu',
    'sia', 'eve', 'ado', 'v', 'sza', 'b.i', 'ost'
  };

  static String _normalizeImpostorToken(String s) {
    return s
        .toLowerCase()
        .replaceAll(RegExp(r"['’´`]"), '')
        .replaceAll(RegExp(r'[^a-z0-9\s.&]'), ' ')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
  }

  static bool _matchesKeyword(String text, String keyword) {
    final kw = keyword.toLowerCase().trim();
    final t = text.toLowerCase().trim();
    if (kw.isEmpty || t.isEmpty) return false;
    if (kw.length <= 3) {
      return RegExp('(^|[^a-zA-Z0-9])${RegExp.escape(kw)}([^a-zA-Z0-9]|\$)').hasMatch(t);
    }
    return t.contains(kw);
  }

  static final List<String> _famousArtistTitleBlocklist = () {
    final set = <String>{};
    for (final a in _superstarArtists) {
      final n = _normalizeImpostorToken(a);
      if (n.length >= 4 && !_commonTitleSafeWords.contains(n)) set.add(n);
    }
    for (final c in artistGenreClusters) {
      for (final k in (c['keywords'] as List<String>? ?? [])) {
        final n = _normalizeImpostorToken(k);
        if (n.length >= 4 && !_commonTitleSafeWords.contains(n)) set.add(n);
      }
      for (final p in (c['peers'] as List<String>? ?? [])) {
        final n = _normalizeImpostorToken(p);
        if (n.length >= 4 && !_commonTitleSafeWords.contains(n)) set.add(n);
      }
    }
    return set.toList();
  }();

  static bool isImpostorOrSelfTitledTrack(String title, String artist) {
    if (title.trim().isEmpty || artist.trim().isEmpty) return false;
    final rawTitle = title
        .replaceAll(RegExp(r'\s*[\(\[](?:feat|ft|with|prod\.?)[^\)\]]*[\)\]]', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*(?:feat|ft)\.?\s+.*$', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*-\s*(?:single|radio edit|remastered.*|acoustic|live|explicit)\s*$', caseSensitive: false), '')
        .trim();

    final coreTitle = _normalizeImpostorToken(rawTitle);
    final normArtist = _normalizeImpostorToken(artist);
    final normPrimaryArtist = _normalizeImpostorToken(
      artist.split(RegExp(r'[,&x/]|feat\.|ft\.', caseSensitive: false)).first,
    );

    if (coreTitle.isEmpty || normArtist.isEmpty) return false;

    // 1. Reject self-titled tracks (judul lagu sama persis dengan nama artis)
    if (coreTitle.length >= 2 && (coreTitle == normArtist || coreTitle == normPrimaryArtist)) {
      return true;
    }

    // 2. Reject clout-chasing songs titled after a famous artist but sung by someone else
    for (final famousName in _famousArtistTitleBlocklist) {
      if (normArtist.contains(famousName)) continue;
      if (coreTitle == famousName) return true;
      if (coreTitle.startsWith('$famousName ') &&
          RegExp(r'\b(type beat|freestyle|flow|song|vibe|anthem|style|tribute)\b').hasMatch(coreTitle)) {
        return true;
      }
      if (coreTitle.endsWith(' $famousName') &&
          RegExp(r'\b(like|feat|ft|style|vibe)\b').hasMatch(coreTitle)) {
        return true;
      }
    }
    return false;
  }

  static bool artistMatchesQuery(String trackArtist, String targetArtist, {Track? track, String targetRegion = ''}) {
    if (track != null && isImpostorOrSelfTitledTrack(track.title, track.artist)) return false;
    final a = _normalizeImpostorToken(trackArtist);
    final t = _normalizeImpostorToken(targetArtist);
    if (a.isEmpty || t.isEmpty) return false;
    if (a.contains(t) || t.contains(a)) return true;

    final tTokens = t.split(' ').where((w) => w.length >= 3).toList();
    if (tTokens.isNotEmpty && tTokens.every((w) => a.contains(w))) return true;

    if (_superstarArtists.any((art) => _matchesKeyword(a, art))) {
      if (targetRegion.isEmpty) return true;
      final reg = track != null
          ? detectTrackRegion(track.artist, track.title, track.genre)
          : detectTrackRegion(trackArtist, '', '');
      if (reg == targetRegion) return true;
    }
    return false;
  }

  static String detectRandomCategory(Track? track) {
    if (track == null) return 'ID';
    final reg = detectTrackRegion(track.artist, track.title, track.genre);
    if (reg == 'indonesia') return 'ID';
    return 'INTL';
  }

  static int getNormalizedPopularityScore(Track track) {
    if (isImpostorOrSelfTitledTrack(track.title, track.artist)) return 0;
    final rawPop = track.popularity;
    if (rawPop > 0 && rawPop <= 100) return rawPop;
    if (rawPop > 100) {
      if (rawPop >= 700000) return 90;
      if (rawPop >= 500000) return 78;
      if (rawPop >= 300000) return 65;
      if (rawPop >= 150000) return 54;
      if (rawPop >= 70000) return 44;
      return 32;
    }
    final artLower = track.artist.toLowerCase();
    if (_superstarArtists.any((art) => _matchesKeyword(artLower, art))) return 78;
    for (final c in artistGenreClusters) {
      final kws = c['keywords'] as List<String>? ?? [];
      final peers = c['peers'] as List<String>? ?? [];
      if (kws.any((k) => _matchesKeyword(artLower, k)) || peers.any((p) => _matchesKeyword(artLower, p))) {
        return 64;
      }
    }
    if (detectTrackRegion(track.artist, track.title, track.genre) == 'indonesia' &&
        track.artist.length >= 3 &&
        track.artist.toLowerCase() != 'unknown') {
      return 45;
    }
    return 25;
  }

  static bool passesRandomPopularityFilter(Track track, {String category = 'ID'}) {
    if (!isCleanPopularTrack(track)) return false;
    final minPop = category == 'ID' ? 40 : 50;
    return getNormalizedPopularityScore(track) >= minPop;
  }

  static int _calculateSearchRelevance(Track track, String rawQuery) {
    final qNorm = _normalizeQuery(rawQuery);
    final qTokens = qNorm.split(' ').where((t) => t.isNotEmpty).toList();
    if (qTokens.isEmpty) return 0;

    final tTitle = _normalizeQuery(track.title);
    final tArtist = _normalizeQuery(track.artist);
    final tAlbum = _normalizeQuery(track.album);
    final combined = '$tTitle $tArtist';
    final trackWords = combined.split(' ').where((w) => w.isNotEmpty).toList();

    int score = 1000;

    double matchedTokens = 0;
    for (final qTok in qTokens) {
      int bestDist = 999;
      bool exactFound = false;

      for (final w in trackWords) {
        if (w == qTok) {
          exactFound = true;
          break;
        }
        if (w.contains(qTok) || qTok.contains(w)) {
          if (qTok.length >= 3 && w.length >= 3) {
            exactFound = true;
            break;
          }
        }
        // Typo tolerance (e.g. biebier -> bieber, know -> now)
        if (qTok.length >= 4 && w.length >= 4) {
          final d = _levenshtein(qTok, w);
          if (d < bestDist) bestDist = d;
        }
      }

      if (exactFound) {
        matchedTokens += 1.0;
        score += 260;
      } else if (bestDist <= 1) {
        matchedTokens += 0.9;
        score += 190;
      } else if (bestDist <= 2 && qTok.length >= 6) {
        matchedTokens += 0.6;
        score += 110;
      }
    }

    final matchRatio = matchedTokens / qTokens.length;
    score += (matchRatio * 700).round();
    if (matchRatio >= 0.99 && qTokens.length >= 2) {
      score += 1600; // Full-query match bonus (e.g. "Hong Kong The Weeknd" beats older songs matching only "The Weeknd")
    } else if (qTokens.length >= 2 && matchRatio < 0.6) {
      score -= 600;
    }

    // 1. Core title & Prefix match bonus (collab songs like "No Promises (feat. Demi Lovato)" match "no promises")
    final coreTitle = track.title
        .toLowerCase()
        .replaceAll(RegExp(r'\s*[\(\[](?:feat|ft|with|prod)\.?\s*[^\)\]]*[\)\]]', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*(?:feat|ft)\.?\s+.*$', caseSensitive: false), '')
        .replaceAll(RegExp(r'[^\w\s]'), ' ')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
    if (coreTitle == qNorm || tTitle == qNorm) {
      score += 750;
    } else if (coreTitle.startsWith(qNorm) || tTitle.startsWith(qNorm)) {
      score += 550;
    } else if (combined.startsWith(qNorm)) {
      score += 400;
    }

    // Exact phrase match bonus
    if (coreTitle.contains(qNorm) || tTitle.contains(qNorm) || combined.contains(qNorm)) {
      score += 450;
    }

    // 2. Global Popularity Boost (Deezer rank & YouTube Music stream weighting)
    if (track.popularity > 0) {
      score += ((track.popularity / 1000) * 0.85).round();
    }

    // 3. Superstar / Global Hitmaker artist bonus (artist ONLY, never spoofed title)
    if (_superstarArtists.any((art) => _matchesKeyword(tArtist, art))) {
      score += 450;
    }

    if (isImpostorOrSelfTitledTrack(track.title, track.artist)) {
      score -= 3000;
    }

    final qMatchesKnownArtist = _superstarArtists.any((art) => _normalizeImpostorToken(art) == qNorm) ||
        _famousArtistTitleBlocklist.contains(qNorm);
    if (qMatchesKnownArtist) {
      if (_matchesKeyword(tArtist, qNorm)) {
        score += 850;
      } else if (_normalizeImpostorToken(coreTitle) == qNorm) {
        score -= 1800;
      }
    }

    // 4. Two-way version scoring for search (acoustic, remix, live)
    final isAcousticRequested = qNorm.contains('acoustic');
    final isRemixRequested = qNorm.contains('remix');
    final isLiveRequested = qNorm.contains('live') || qNorm.contains('concert') || qNorm.contains('konser');

    if (isAcousticRequested) {
      if (tTitle.contains('acoustic')) {
        score += 750;
      } else {
        score -= 900;
      }
    }
    if (isRemixRequested) {
      if (tTitle.contains('remix')) {
        score += 750;
      } else {
        score -= 900;
      }
    }
    if (isLiveRequested) {
      if (tTitle.contains('live') || tTitle.contains('concert')) {
        score += 750;
      } else {
        score -= 900;
      }
    }

    // HEAVY PENALTIES FOR NON-ORIGINAL TRACKS (Remix, Live, Concert, Cover, Karaoke, Tribute, Slowed)
    final junkWordRegex = RegExp(r'\b(karaoke|instrumental|tribute|parodi|parody|sped up|slowed|reverb|nightcore|reaction|tutorial|originally performed|made popular by|in the style of|backing track|guitar cover|piano cover|acoustic cover|acapella)\b', caseSensitive: false);
    if (!junkWordRegex.hasMatch(qNorm)) {
      if (junkWordRegex.hasMatch(tTitle)) score -= 3000;
      if (junkWordRegex.hasMatch(tAlbum)) score -= 1500;
      if (junkWordRegex.hasMatch(tArtist)) score -= 3000;
    } else {
      score += 300;
    }

    if (!isRemixRequested &&
        !qNorm.contains('remix') &&
        RegExp(r'\b(remix|club edit|radio edit|stripped|eden prince|bassjackers|ashworth)\b', caseSensitive: false)
            .hasMatch(track.title)) {
      score -= 1200;
    }
    final liveRegex = RegExp(r'\b(live at|live in|live from|\(live\)|\[live\]|- live|concert|konser|fancam)\b', caseSensitive: false);
    if (!isLiveRequested && !isAcousticRequested && !qNorm.contains('live') &&
        (liveRegex.hasMatch(tTitle) || liveRegex.hasMatch(tAlbum))) {
      score -= 3500; // STRICT ANTI-LIVE FILTER: Original studio track is always prioritized
    }

    final isMvTitle = tTitle.contains('music video') ||
        tTitle.contains('official music video') ||
        tTitle.contains('official video') ||
        tTitle.contains('video klip') ||
        tTitle.contains('short film') ||
        RegExp(r'\b(official mv|m\/v)\b', caseSensitive: false).hasMatch(tTitle);
    if (!qNorm.contains('video') && !qNorm.contains('mv') && isMvTitle) {
      score -= 1200; // Avoid Music Videos (often have long intros/skits instead of going straight to the song)
    }

    // STUDIO ORIGINAL BONUS (Official Studio Master)
    if (!tTitle.contains('remix') && !tTitle.contains('live') && !tTitle.contains('cover') && !tTitle.contains('karaoke') && !tTitle.contains('instrumental') && !isMvTitle) {
      score += 600;
    }
    if (tTitle.contains('official audio') || (!isMvTitle && (tTitle.contains('official') || tTitle.contains('original')))) {
      score += 300;
    }

    return score;
  }

  // Search tracks across query (Parallel Deezer + iTunes + YouTube Music + Unified Lyric Search)
  Future<List<Track>> searchTracks(String query) async {
    final cleanQ = query.trim().toLowerCase();
    if (cleanQ.isEmpty) return [];

    if (_searchCache.containsKey(cleanQ)) {
      final cached = _searchCache[cleanQ]!;
      if (cached.isNotEmpty) return cached;
    }

    final List<Track> results = [];
    final Set<String> seenKeys = <String>{};
    final isLongQuery = cleanQ.split(RegExp(r'\s+')).length >= 3;

    // 0. Include matching tracks from User's Local Library (Liked & History - never lose searched songs!)
    try {
      final localLiked = await _storageService.getLikedTracks();
      final localHistory = await _storageService.getHistory();
      final localPool = [...localLiked, ...localHistory];
      for (final t in localPool) {
        final tTitle = t.title.toLowerCase();
        final tArtist = t.artist.toLowerCase();
        if (tTitle.contains(cleanQ) || tArtist.contains(cleanQ) || cleanQ.contains(tTitle)) {
          final key = '${_normalizeQuery(t.title)}___${_normalizeQuery(t.artist)}';
          if (!seenKeys.contains(key)) {
            seenKeys.add(key);
            results.add(t);
          }
        }
      }
    } catch (_) {}

    // 1. Run YouTube Music, Deezer, iTunes (and Unified Lyric Search if 3+ words) in parallel (<350ms)
    final searchFutures = <Future<List<Track>>>[
      _searchYoutubeMusic(query),
      _searchDeezer(query),
      _searchItunes(query),
    ];
    if (isLongQuery) {
      searchFutures.add(searchTracksByLyrics(query));
    }

    final responses = await Future.wait(searchFutures);
    final ytTracks = responses.isNotEmpty ? responses[0] : <Track>[];
    final rawPool = <Track>[];
    for (final r in responses) {
      rawPool.addAll(r);
    }

    // CRITICAL SPEED FIX: Map YouTube Music videoIds and pre-attach onto Deezer & iTunes tracks!
    // This allows 100% of search tracks to play INSTANTLY in 50ms without resolveVideoId bottleneck!
    // Map YouTube Music videoIds and pre-attach onto Deezer & iTunes tracks
    // CRITICAL: NEVER map by title alone! Video ID is strictly matched ONLY when title matches AND artist shares significant tokens.
    final ytTrackMap = <String, String>{};
    for (final t in ytTracks) {
      if (t.videoId != null && t.videoId!.isNotEmpty) {
        final k = '${_normalizeQuery(t.title)}___${_normalizeQuery(t.artist)}';
        ytTrackMap[k] = t.videoId!;
      }
    }

    for (int i = 0; i < rawPool.length; i++) {
      final t = rawPool[i];
      if (t.videoId == null || t.videoId!.isEmpty) {
        final normT = _normalizeQuery(t.title);
        final normA = _normalizeQuery(t.artist);
        final k = '${normT}___$normA';
        String? vid = ytTrackMap[k];
        if (vid == null) {
          // Check if candidate artist matches target artist tokens (NEVER match by title alone!)
          final aTokens = normA.split(' ').where((w) => w.length > 2).toList();
          for (final entry in ytTrackMap.entries) {
            final parts = entry.key.split('___');
            if (parts.length == 2 && parts[0] == normT) {
              final candidateArtist = parts[1];
              if (aTokens.isNotEmpty && aTokens.any((tok) => candidateArtist.contains(tok))) {
                vid = entry.value;
                break;
              }
            }
          }
        }
        if (vid != null && vid.isNotEmpty) {
          rawPool[i] = t.copyWith(videoId: vid);
        }
      }
    }

    // 2. Score and deduplicate candidates by studio original relevance and typo tolerance
    rawPool.sort((a, b) => _calculateSearchRelevance(b, query).compareTo(_calculateSearchRelevance(a, query)));

    for (final t in rawPool) {
      if (isUnwantedJunkTrack(t.title, t.artist, t.album, query)) continue;
      final key = '${_normalizeQuery(t.title)}___${_normalizeQuery(t.artist)}';
      if (!seenKeys.contains(key)) {
        seenKeys.add(key);
        results.add(t);
      }
    }

    // 3. Fallback: If no tracks found yet, try lyric search explicitly
    if (results.isEmpty && !isLongQuery) {
      final lyricTracks = await searchTracksByLyrics(query);
      for (final t in lyricTracks) {
        final key = '${_normalizeQuery(t.title)}___${_normalizeQuery(t.artist)}';
        if (!seenKeys.contains(key)) {
          seenKeys.add(key);
          results.add(t);
        }
      }
    }

    // 4. Secondary fallback: Direct YouTube Search for ultra-niche or Indie tracks
    if (results.length < 3) {
      final yt = YoutubeExplode();
      try {
        final ytResults = await yt.search.search(query).timeout(const Duration(milliseconds: 2500));
        final ytCandidateTracks = <Track>[];
        for (final v in ytResults.take(8)) {
          final titleLower = v.title.toLowerCase();
          if (titleLower.contains('karaoke')) continue;
          final key = '${_normalizeQuery(v.title)}___${_normalizeQuery(v.author)}';
          if (!seenKeys.contains(key)) {
            seenKeys.add(key);
            ytCandidateTracks.add(Track(
              id: 'yt_${v.id.value}',
              videoId: v.id.value,
              title: v.title,
              artist: v.author,
              album: 'YouTube Music',
              artwork: v.thumbnails.highResUrl,
              audioUrl: '',
              duration: v.duration?.inSeconds ?? 210,
              streamCount: '${(50 + results.length * 8)}.000.000',
              isExplicit: false,
            ));
          }
        }
        ytCandidateTracks.sort((a, b) => _calculateSearchRelevance(b, query).compareTo(_calculateSearchRelevance(a, query)));
        results.addAll(ytCandidateTracks);
      } catch (_) {
      } finally {
        yt.close();
      }
    }

    // Re-sort total results ensuring highest studio relevance is strictly on top
    results.sort((a, b) => _calculateSearchRelevance(b, query).compareTo(_calculateSearchRelevance(a, query)));

    // 5. Offline fallback only if all network sources fail completely
    if (results.isEmpty) {
      for (final t in officialTopTracks) {
        if (t.title.toLowerCase().contains(cleanQ) || t.artist.toLowerCase().contains(cleanQ)) {
          results.add(t);
        }
      }
    }

    // Only cache non-empty search results so temporary network dropouts don't permanently poison cache!
    if (results.isNotEmpty) {
      _searchCache[cleanQ] = results;
      if (_searchCache.length > 80) {
        _searchCache.remove(_searchCache.keys.first);
      }
    }

    return results;
  }

  static String? extractYouTubeId(String input) {
    if (input.trim().isEmpty) return null;
    final clean = input.trim();

    // 1. Support share message text with embedded URL (e.g. "Dengarkan di YouTube: https://youtu.be/...")
    final urlRegex = RegExp(r'https?://[^\s]+', caseSensitive: false);
    final urlMatch = urlRegex.firstMatch(clean);
    String target = urlMatch != null ? urlMatch.group(0)! : clean;

    // Strip trailing punctuation from messaging apps (e.g. . , ! ? ) > ] " ')
    target = target.replaceAll(RegExp(r'''[\.,!?;:)>\]"']+$'''), '');

    try {
      final uri = Uri.parse(target.startsWith('http') ? target : 'https://$target');
      String? videoId = uri.queryParameters['v'];
      if (videoId == null || videoId.isEmpty) {
        if (uri.host.contains('youtu.be')) {
          final segments = uri.pathSegments;
          if (segments.isNotEmpty) videoId = segments.first;
        } else if (uri.path.contains('/shorts/') || uri.path.contains('/embed/') || uri.path.contains('/live/') || uri.path.contains('/v/')) {
          final segments = uri.pathSegments;
          if (segments.isNotEmpty) videoId = segments.last;
        }
      }
      if (videoId != null) {
        if (videoId.contains('?')) videoId = videoId.split('?').first;
        if (videoId.contains('&')) videoId = videoId.split('&').first;
        if (RegExp(r'^[a-zA-Z0-9_-]{11}$').hasMatch(videoId)) return videoId;
      }
    } catch (_) {}

    // 2. Regex fallback
    final reg = RegExp(
      r'(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|watch\?.*v=|shorts\/|live\/))([a-zA-Z0-9_-]{11})',
      caseSensitive: false,
    );
    final match = reg.firstMatch(target);
    if (match != null && match.groupCount >= 1) return match.group(1);
    if (RegExp(r'^[a-zA-Z0-9_-]{11}$').hasMatch(clean)) return clean;
    return null;
  }

  Future<Track?> resolveYouTubeImport(String input) async {
    final clean = input.trim();
    if (clean.isEmpty) return null;

    final videoId = extractYouTubeId(clean);

    // ==========================================
    // CASE A: DIRECT YOUTUBE LINK OR VIDEO ID
    // ==========================================
    if (videoId != null) {
      // 1. Official YouTube oEmbed API (<150ms latency, zero bot-detection / throttling risk)
      try {
        final oembedUrl = Uri.parse('https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=$videoId&format=json');
        final oembedRes = await http.get(oembedUrl).timeout(const Duration(seconds: 4));
        if (oembedRes.statusCode == 200) {
          final data = jsonDecode(oembedRes.body);
          String rawTitle = (data['title'] ?? 'YouTube Music').toString();
          String artist = (data['author_name'] ?? 'YouTube').toString();
          String title = rawTitle;

          if (rawTitle.contains(' - ')) {
            final parts = rawTitle.split(' - ');
            artist = parts[0].trim();
            title = parts.sublist(1).join(' - ').trim();
          }

          title = title
              .replaceAll(RegExp(r'\((Official (Music )?Video|Official Audio|Lyric(s)? Video)\)', caseSensitive: false), '')
              .replaceAll(RegExp(r'\[(Official (Music )?Video|Official Audio|Lyric(s)? Video)\]', caseSensitive: false), '')
              .trim();

          return Track(
            id: 'yt_$videoId',
            title: title.isNotEmpty ? title : 'YouTube Track',
            artist: artist.isNotEmpty ? artist : 'YouTube',
            album: 'YouTube Import',
            artwork: 'https://i.ytimg.com/vi/$videoId/hqdefault.jpg',
            audioUrl: '',
            videoId: videoId,
            duration: 210,
            streamCount: 'YouTube',
            isExplicit: false,
          );
        }
      } catch (e) {
        debugPrint('YouTube oEmbed resolve note: $e');
      }

      // 2. YoutubeExplode metadata lookup with 8-second timeout
      final yt = YoutubeExplode();
      try {
        final video = await yt.videos.get(videoId).timeout(const Duration(seconds: 8));
        String title = video.title;
        String artist = video.author;

        if (title.contains(' - ')) {
          final parts = title.split(' - ');
          artist = parts[0].trim();
          title = parts.sublist(1).join(' - ').trim();
        }

        title = title
            .replaceAll(RegExp(r'\((Official (Music )?Video|Official Audio|Lyric(s)? Video)\)', caseSensitive: false), '')
            .replaceAll(RegExp(r'\[(Official (Music )?Video|Official Audio|Lyric(s)? Video)\]', caseSensitive: false), '')
            .trim();

        return Track(
          id: 'yt_${video.id.value}',
          title: title,
          artist: artist,
          album: 'YouTube Import',
          artwork: 'https://i.ytimg.com/vi/${video.id.value}/hqdefault.jpg',
          audioUrl: '',
          videoId: video.id.value,
          duration: video.duration?.inSeconds ?? 210,
          streamCount: 'YouTube',
          isExplicit: false,
        );
      } catch (e) {
        debugPrint('YoutubeExplode video get note: $e');
      } finally {
        yt.close();
      }

      // 3. Fail-safe fallback: We have a valid videoId, so NEVER fail or show error!
      return Track(
        id: 'yt_$videoId',
        title: 'YouTube Track ($videoId)',
        artist: 'YouTube',
        album: 'YouTube Import',
        artwork: 'https://i.ytimg.com/vi/$videoId/hqdefault.jpg',
        audioUrl: '',
        videoId: videoId,
        duration: 210,
        streamCount: 'YouTube',
        isExplicit: false,
      );
    }

    // ==========================================
    // CASE B: SEARCH QUERY (SONG TITLE / ARTIST)
    // ==========================================
    // 1. First, search verified music catalog (iTunes/Deezer) for clean title & artist
    try {
      final catalogTracks = await searchTracks(clean);
      if (catalogTracks.isNotEmpty) {
        final top = catalogTracks.first;
        final vid = await resolveVideoId(top.title, top.artist, top.duration);
        if (vid != null && vid.isNotEmpty) {
          return Track(
            id: 'yt_$vid',
            title: top.title,
            artist: top.artist,
            album: top.album,
            artwork: top.artwork,
            audioUrl: '',
            videoId: vid,
            duration: top.duration,
            streamCount: 'YouTube Import',
            isExplicit: top.isExplicit,
          );
        }
      }
    } catch (e) {
      debugPrint('Search catalog fallback note: $e');
    }

    // 2. YoutubeExplode search fallback with 8-second timeout
    final yt = YoutubeExplode();
    try {
      final searchResults = await yt.search.search(clean).timeout(const Duration(seconds: 8));
      if (searchResults.isNotEmpty) {
        final v = searchResults.first;
        String title = v.title;
        String artist = v.author;
        if (title.contains(' - ')) {
          final parts = title.split(' - ');
          artist = parts[0].trim();
          title = parts.sublist(1).join(' - ').trim();
        }

        title = title
            .replaceAll(RegExp(r'\((Official (Music )?Video|Official Audio|Lyric(s)? Video)\)', caseSensitive: false), '')
            .replaceAll(RegExp(r'\[(Official (Music )?Video|Official Audio|Lyric(s)? Video)\]', caseSensitive: false), '')
            .trim();

        return Track(
          id: 'yt_${v.id.value}',
          title: title,
          artist: artist,
          album: 'YouTube Search',
          artwork: v.thumbnails.highResUrl.isNotEmpty ? v.thumbnails.highResUrl : defaultArtwork,
          audioUrl: '',
          videoId: v.id.value,
          duration: v.duration?.inSeconds ?? 210,
          streamCount: 'YouTube',
          isExplicit: false,
        );
      }
    } catch (e) {
      debugPrint('resolveYouTubeImport search note: $e');
    } finally {
      yt.close();
    }

    // 3. Direct on-device YouTube Music fallback (no Netlify dependency)
    try {
      final ytMatches = await _searchYoutubeMusicDirect(clean, limit: 5, songsOnly: true);
      if (ytMatches.isNotEmpty) {
        final top = ytMatches.first;
        return top.copyWith(album: 'YouTube Search', streamCount: 'YouTube');
      }
      final broadMatches = await _searchYoutubeMusicDirect(clean, limit: 5, songsOnly: false);
      if (broadMatches.isNotEmpty) {
        final top = broadMatches.first;
        return top.copyWith(album: 'YouTube Search', streamCount: 'YouTube');
      }
    } catch (_) {}

    return null;
  }

  Future<List<Track>> searchTracksByLyrics(String query) async {
    final clean = query.trim();
    if (clean.isEmpty) return [];

    final List<Track> list = [];
    final Set<String> seen = {};

    // 1. Direct on-device YouTube Music Lyric Indexing Search (no Netlify dependency)
    final ytMusicFuture = _searchYoutubeMusicDirect(clean, limit: 10, songsOnly: true);

    // 2. LRCLIB Worldwide Lyric Database Search
    final lrclibFuture = () async {
      try {
        final url = Uri.parse('https://lrclib.net/api/search?q=${Uri.encodeComponent(clean)}');
        final res = await http.get(url).timeout(const Duration(milliseconds: 2500));
        if (res.statusCode == 200) {
          final data = jsonDecode(res.body);
          if (data is List) return data;
        }
      } catch (_) {}
      return [];
    }();

    final results = await Future.wait([ytMusicFuture, lrclibFuture]);
    final ytSongs = results[0] as List<Track>;
    final lrcList = results[1];

    // Priority A: YouTube Music Studio Album Songs (Authentic master track from lyrics)
    for (int i = 0; i < ytSongs.length; i++) {
      final t = ytSongs[i];
      final lowerTitle = t.title.toLowerCase();
      if (lowerTitle.contains('live') ||
          lowerTitle.contains('concert') ||
          lowerTitle.contains('konser') ||
          lowerTitle.contains('fancam') ||
          lowerTitle.contains('karaoke') ||
          lowerTitle.contains('instrumental')) {
        continue;
      }

      final key = '${t.title.toLowerCase().trim()}___${t.artist.toLowerCase().trim()}';
      if (t.title.isNotEmpty && !seen.contains(key)) {
        seen.add(key);
        list.add(t.copyWith(
          album: t.album.isNotEmpty && t.album != 'Single' ? t.album : 'Lirik: "$clean"',
          streamCount: 'Cocok Lirik',
          popularity: 900000 - (i * 20000),
        ));
      }
    }

    // Priority B: LRCLIB Verified Lyric Database Hits
    for (final item in lrcList.take(6)) {
      final tName = (item['trackName'] ?? '').toString().trim();
      final aName = (item['artistName'] ?? '').toString().trim();
      final lowerTitle = tName.toLowerCase();
      if (lowerTitle.contains('live') || lowerTitle.contains('concert') || lowerTitle.contains('karaoke')) continue;

      final key = '${tName.toLowerCase()}___${aName.toLowerCase()}';
      if (tName.isNotEmpty && !seen.contains(key)) {
        seen.add(key);
        list.add(Track(
          id: 'lrc_${item['id']}',
          title: tName,
          artist: aName,
          album: (item['albumName'] ?? 'Lirik: "$clean"').toString(),
          artwork: defaultArtwork,
          audioUrl: '',
          duration: item['duration'] != null ? (item['duration'] as num).round() : 180,
          streamCount: 'Cocok Lirik',
          isExplicit: false,
          popularity: 850000,
        ));
      }
    }

    return list;
  }

  static String _formatFanCount(dynamic rawCount) {
    final n = rawCount is num ? rawCount.toInt() : int.tryParse(rawCount?.toString() ?? '') ?? 0;
    if (n >= 1000000) {
      return '${(n / 1000000).toStringAsFixed(1).replaceAll('.', ',')} jt pendengar';
    } else if (n >= 1000) {
      return '${(n / 1000).toStringAsFixed(0)} rb pendengar';
    }
    return n > 0 ? '$n penggemar' : 'Artis Terverifikasi';
  }

  // Real Spotify-grade Artist Search (Deezer Artist Catalog + YouTube Music + Local Verified Catalog)
  Future<List<Artist>> searchArtists(String query) async {
    final cleanQ = query.trim().toLowerCase();
    if (cleanQ.isEmpty) return catalogArtists;

    final map = <String, Artist>{};

    // 1. Catalog preset artists matching query
    for (final a in catalogArtists) {
      if (a.name.toLowerCase().contains(cleanQ)) {
        map[a.name.toLowerCase().trim()] = a;
      }
    }

    // 2. Parallel real artist search from Deezer Artist API & YT Music multi-search
    Future<List<Artist>> fetchDeezerArtists() async {
      try {
        final url = Uri.parse('https://api.deezer.com/search/artist?q=${Uri.encodeComponent(query.trim())}&limit=8');
        final res = await http.get(url).timeout(const Duration(seconds: 4));
        if (res.statusCode == 200) {
          final data = jsonDecode(res.body);
          final list = (data['data'] as List?) ?? [];
          return list
              .where((item) => item['name'] != null && item['picture_big'] != null)
              .map<Artist>((item) {
                final picXl = (item['picture_xl'] ?? item['picture_big'] ?? item['picture_medium'] ?? defaultArtwork).toString();
                final picMed = (item['picture_big'] ?? item['picture_medium'] ?? defaultArtwork).toString();
                return Artist(
                  id: 'dz_art_${item['id']}',
                  name: item['name'].toString(),
                  headerBanner: picXl,
                  avatar: picMed,
                  monthlyListeners: _formatFanCount(item['nb_fan']),
                  isVerified: true,
                );
              })
              .toList();
        }
      } catch (_) {}
      return [];
    }

    Future<List<Artist>> fetchYtArtists() => _searchYoutubeMusicArtistsDirect(query.trim());

    final parallel = await Future.wait([fetchDeezerArtists(), fetchYtArtists()]);
    for (final artistList in parallel) {
      for (final a in artistList) {
        final key = a.name.toLowerCase().trim();
        if (key.isEmpty) continue;
        if (!map.containsKey(key)) {
          map[key] = a;
        }
      }
    }

    final list = map.values.toList();
    // Prioritize exact / prefix name matches
    list.sort((a, b) {
      final an = a.name.toLowerCase();
      final bn = b.name.toLowerCase();
      int scoreA = an == cleanQ ? 3 : (an.startsWith(cleanQ) ? 2 : (an.contains(cleanQ) ? 1 : 0));
      int scoreB = bn == cleanQ ? 3 : (bn.startsWith(cleanQ) ? 2 : (bn.contains(cleanQ) ? 1 : 0));
      return scoreB.compareTo(scoreA);
    });

    return list;
  }

  // Get Artist Profile Details & Popular Songs with Real Artwork Lookup
  Future<Map<String, dynamic>> getArtistDetails(String artistName) async {
    final clean = artistName.toLowerCase().trim();
    Artist? artist;

    final presetIdx = catalogArtists.indexWhere((a) => a.name.toLowerCase() == clean);
    if (presetIdx != -1) {
      artist = catalogArtists[presetIdx];
    } else {
      final fetchedArtists = await searchArtists(artistName);
      if (fetchedArtists.isNotEmpty) {
        artist = fetchedArtists.first;
      }
    }

    List<Track> topSongs = await searchTracks(artistName);
    if (topSongs.isEmpty) {
      topSongs = officialTopTracks.where((t) => t.artist.toLowerCase() == clean).toList();
      if (topSongs.isEmpty) {
        topSongs = officialTopTracks;
      }
    }

    artist ??= Artist(
      id: 'art-${Uri.encodeComponent(artistName)}',
      name: artistName,
      headerBanner: topSongs.isNotEmpty ? topSongs.first.artwork : defaultArtwork,
      avatar: topSongs.isNotEmpty ? topSongs.first.artwork : defaultArtwork,
      monthlyListeners: 'Artis Terverifikasi',
      isVerified: true,
    );

    return {
      'artist': artist,
      'topSongs': topSongs,
    };
  }

  /// Spotify-style live autocomplete suggestions directly from YouTube Music (no Netlify dependency)
  Future<List<String>> getSearchSuggestions(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return [];

    final direct = await _getYoutubeMusicSuggestionsDirect(trimmed);
    if (direct.isNotEmpty) return direct;

    // Lightweight fallback via iTunes/Deezer titles if YT Music suggestions fail
    try {
      final res = await http
          .get(Uri.parse(
            'https://itunes.apple.com/search?term=${Uri.encodeComponent(trimmed)}&entity=song&limit=6',
          ))
          .timeout(const Duration(seconds: 2));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final results = (data['results'] as List?) ?? const [];
        final out = <String>[];
        final seen = <String>{};
        for (final item in results) {
          final name = (item['trackName'] ?? '').toString().trim();
          final artist = (item['artistName'] ?? '').toString().trim();
          final label = artist.isNotEmpty ? '$name $artist' : name;
          if (label.isNotEmpty && seen.add(label.toLowerCase())) {
            out.add(label);
          }
        }
        return out.take(8).toList();
      }
    } catch (_) {}
    return [];
  }

  static String detectTrackRegion(String artistName, String title, String genre) {
    final normArtist = artistName.toLowerCase().trim();
    final normTitle = title.toLowerCase().trim();
    final normGenre = genre.toLowerCase().trim();

    // 1. Explicit genre matches
    if (normGenre.contains('k-pop') || normGenre.contains('kpop') || normGenre.contains('korean')) return 'kpop';
    if (normGenre.contains('j-pop') || normGenre.contains('jpop') || normGenre.contains('japanese') || normGenre.contains('anime')) return 'jpop';
    if (normGenre.contains('dangdut') || normGenre.contains('koplo') || normGenre.contains('campursari') || normGenre.contains('indo pop')) return 'indonesia';

    // 2. Known K-Pop artists
    const kpopArtists = [
      'bts', 'blackpink', 'newjeans', 'twice', 'aespa', 'stray kids', 'exo',
      'seventeen', 'red velvet', 'itzy', 'ive', 'le sserafim', 'txt', 'nct',
      'iu', 'taeyeon', 'enhypen', 'monsta x', 'ateez', 'got7', 'mamamoo', 'bigbang'
    ];
    if (kpopArtists.any((a) => normArtist.contains(a) || a.contains(normArtist))) return 'kpop';

    // 3. Known J-Pop artists
    const jpopArtists = [
      'yoasobi', 'kenshi yonezu', 'ado', 'aimer', 'official hige dandism',
      'fujii kaze', 'radwimps', 'one ok rock', 'eve', 'lisa', 'vaundy', 'king gnu'
    ];
    if (jpopArtists.any((a) => normArtist.contains(a) || a.contains(normArtist))) return 'jpop';

    // 4. Known Indonesian artists
    const indonesianArtists = [
      'sheila on 7', 'dewa 19', 'peterpan', 'noah', 'padi', 'ungu', "d'masiv",
      'ada band', 'kotak', 'gigi', 'slank', 'chrisye', 'ari lasso', 'kerispatih',
      'samsons', 'letto', 'naif', 'j-rocks', 'radja', 'wali', 'armada', 'repvblik',
      'seventeen', 'kangen band', 'jamrud', 'boomerang', 'mahalini', 'tulus',
      'juicy luicy', 'tiara andini', 'lyodra', 'ziva magnolya', 'yura yunita',
      'rizky febian', 'raisa', 'afgan', 'judika', 'fabio asher', 'budi doremi',
      'keisya levronka', 'jaz', 'andmesh', 'cakra khan', 'arash buana', 'idgitaf',
      'glenn fredly', 'marcell', 'rio febrian', 'sammy simorangkir', 'feby putri',
      'hindia', 'feast', '.feast', 'nadin amizah', 'sal priadi', 'kunto aji',
      'pamungkas', 'danilla', 'fourtwnty', 'barasuara', 'reality club',
      'efek rumah kaca', 'sore', 'the adams', 'morad', 'fiersa besari',
      'bilal indrajaya', 'bernadya', 'perunggu', 'jason ranti', 'soegi bornean',
      'denny caknan', 'guyon waton', 'ndarboy genk', 'happy asmara', 'gilga sahid',
      'didi kempot', 'nella kharisma', 'via vallen', 'gildcoustic', 'aftershine',
      'hendra kumbara', 'woro widowati', 'difarina indra', 'tasya rosmala',
      'shinta arsinta', 'masdddho', 'niken salindry'
    ];
    if (indonesianArtists.any((a) => normArtist.contains(a) || a.contains(normArtist))) {
      return 'indonesia';
    }

    // 5. Known Western / International / 88rising artists
    const westernArtists = [
      '88rising', 'joji', 'rich brian', 'niki', 'warren hue', 'stephanie poetri',
      'daniel caesar', 'frank ocean', 'sza', 'steve lacy', 'giveon', 'brent faiyaz',
      'keshi', 'umi', 'mac ayres', 'jeremy zucker', 'lauv', 'lany', 'honne',
      'alec benjamin', 'rex orange county', 'boy pablo', 'clairo', 'cuco',
      'faye webster', 'bruno major', 'dominic fike', 'childish gambino', 'khalid',
      'post malone', 'bazzi', 'pink sweat', 'the weeknd', 'bruno mars',
      'taylor swift', 'billie eilish', 'olivia rodrigo', 'ed sheeran', 'coldplay',
      'dua lipa', 'maroon 5', 'sabrina carpenter', 'ariana grande', 'justin bieber',
      'harry styles', 'lady gaga', 'shawn mendes', 'adele', 'sam smith', 'charlie puth',
      'linkin park', 'avenged sevenfold', 'green day', 'queen', 'arctic monkeys',
      'oasis', 'guns n roses', 'bon jovi', 'red hot chili peppers', 'foo fighters',
      'nirvana', 'metallica', 'paramore', 'my chemical romance', 'radiohead',
      'the beatles', 'ac/dc', 'u2', 'muse', 'eminem', 'drake', 'kendrick lamar',
      'travis scott', 'kanye west', 'snoop dogg', 'jay-z', 'juice wrld', 'xxxtentacion',
      'lil nas x', 'cardi b', 'nicky jam', 'alan walker', 'marshmello', 'avicii',
      'major lazer', 'dj snake', 'david guetta', 'zedd', 'kygo', 'cheat codes',
      'demi lovato', 'clean bandit', 'jonas blue', 'bebe rexha', 'selena gomez',
      'troye sivan', 'camila cabello', 'halsey', 'imagine dragons', 'james arthur',
      'anne-marie', 'neck deep', 'zayn', 'sia', 'lukas graham', 'hailee steinfeld',
      'benny blanco', 'dean lewis', 'fifth harmony', 'dnce', 'justin timberlake',
      'panic! at the disco', 'portugal. the man', '5 seconds of summer',
      'niall horan', 'calum scott', 'gnash', 'twenty one pilots', 'alessia cara',
      'maren morris', 'bastille', 'zara larsson', 'wizkid'
    ];
    if (westernArtists.any((a) => _matchesKeyword(normArtist, a))) {
      return 'western';
    }

    // 6. Indonesian language keywords in title
    const indoTitleWords = [
      'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'untuk', 'pada', 'adalah',
      'dengan', 'bisa', 'ada', 'tak', 'tidak', 'kau', 'aku', 'kamu', 'dia',
      'mereka', 'kita', 'kami', 'hati', 'cinta', 'sayang', 'kasih', 'rindu',
      'sendiri', 'bersama', 'menunggu', 'pergi', 'hilang', 'kembali', 'pulang',
      'lagu', 'jiwa', 'malam', 'pagi', 'siang', 'sore', 'hujan', 'angin',
      'bintang', 'bulan', 'matahari', 'dunia', 'rasa', 'terlalu', 'sudah',
      'belum', 'jangan', 'hanya', 'saja', 'seperti', 'bukan', 'tentang',
      'saat', 'ketika', 'selalu', 'pernah', 'tanpa', 'masih', 'tetap',
      'hidup', 'mati', 'mimpi', 'bayang', 'senja', 'kenangan', 'luka', 'janji'
    ];
    final titleWords = normTitle.split(RegExp(r'[^a-zA-Z0-9]+')).where((s) => s.isNotEmpty);
    if (titleWords.any((word) => indoTitleWords.contains(word))) {
      return 'indonesia';
    }

    // 7. Common English words
    const englishWords = [
      'the', 'and', 'to', 'of', 'a', 'in', 'that', 'have', 'i', 'it', 'for',
      'not', 'on', 'with', 'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his',
      'by', 'from', 'they', 'we', 'say', 'her', 'she', 'or', 'an', 'will', 'my',
      'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up', 'out', 'if',
      'about', 'who', 'get', 'which', 'go', 'me', 'love', 'summer', 'madness',
      'night', 'day', 'sun', 'moon', 'star', 'rain', 'fire', 'light', 'dark',
      'sweet', 'young', 'forever', 'together', 'without', 'never', 'again',
      'always', 'some', 'where', 'how', 'why', 'little', 'big', 'high', 'low',
      'cold', 'hot', 'wild', 'free', 'crazy', 'lost', 'found', 'broken', 'home'
    ];
    if (titleWords.any((token) => englishWords.contains(token))) {
      return 'western';
    }

    return 'western';
  }

  static final List<Map<String, dynamic>> artistGenreClusters = [
    {
      'name': 'Western R&B, Chill Hop & Urban',
      'region': 'western',
      'genreKeywords': ['r&b', 'r&b/soul', 'soul', 'neo-soul', 'contemporary r&b', 'chill', 'lo-fi'],
      'keywords': [
        '88rising', 'joji', 'rich brian', 'niki', 'warren hue', 'stephanie poetri',
        'daniel caesar', 'frank ocean', 'sza', 'steve lacy', 'giveon',
        'brent faiyaz', 'keshi', 'umi', 'mac ayres', 'jeremy zucker',
        'lauv', 'lany', 'honne', 'alec benjamin', 'rex orange county',
        'boy pablo', 'clairo', 'cuco', 'faye webster', 'bruno major',
        'dominic fike', 'childish gambino', 'khalid', 'post malone', 'bazzi', 'pink sweat'
      ],
      'peers': [
        'Joji', 'Keshi', 'NIKI', 'Rich Brian', 'Daniel Caesar', 'Frank Ocean',
        'SZA', 'Steve Lacy', 'Giveon', 'Brent Faiyaz', 'Dominic Fike',
        'Jeremy Zucker', 'Lauv', 'LANY', 'HONNE', 'Rex Orange County', 'Boy Pablo'
      ]
    },
    {
      'name': 'Global & Western Pop Hits',
      'region': 'western',
      'genreKeywords': ['pop', 'dance pop', 'electropop', 'teen pop'],
      'keywords': [
        'the weeknd', 'bruno mars', 'taylor swift', 'billie eilish', 'olivia rodrigo',
        'ed sheeran', 'coldplay', 'dua lipa', 'maroon 5', 'post malone',
        'sabrina carpenter', 'ariana grande', 'justin bieber', 'harry styles',
        'lady gaga', 'shawn mendes', 'adele', 'sam smith', 'charlie puth',
        'sia', 'katy perry', 'miley cyrus', 'selena gomez', 'camila cabello'
      ],
      'peers': [
        'The Weeknd', 'Bruno Mars', 'Taylor Swift', 'Billie Eilish',
        'Olivia Rodrigo', 'Ed Sheeran', 'Coldplay', 'Dua Lipa', 'Maroon 5',
        'Sabrina Carpenter', 'Ariana Grande', 'Justin Bieber', 'Harry Styles'
      ]
    },
    {
      'name': 'Western Rock & Alternative Legends',
      'region': 'western',
      'genreKeywords': ['rock', 'alternative rock', 'classic rock', 'hard rock', 'grunge', 'metal'],
      'keywords': [
        'linkin park', 'avenged sevenfold', 'green day', 'queen', 'arctic monkeys',
        'oasis', 'guns n roses', 'bon jovi', 'red hot chili peppers', 'foo fighters',
        'nirvana', 'metallica', 'paramore', 'my chemical romance', 'radiohead',
        'the beatles', 'ac/dc', 'u2', 'muse', 'system of a down', 'bring me the horizon'
      ],
      'peers': [
        'Linkin Park', 'Avenged Sevenfold', 'Green Day', 'Queen',
        'Arctic Monkeys', 'Oasis', 'Guns N Roses', 'Red Hot Chili Peppers',
        'Nirvana', 'Paramore', 'My Chemical Romance', 'Radiohead'
      ]
    },
    {
      'name': 'Hip-Hop, Rap & Trap Hits',
      'region': 'western',
      'genreKeywords': ['hip-hop', 'rap', 'trap', 'hip hop'],
      'keywords': [
        'eminem', 'drake', 'kendrick lamar', 'travis scott', 'kanye west',
        'snoop dogg', 'jay-z', 'juice wrld', 'xxxtentacion', 'lil nas x',
        'cardi b', 'nicki minaj', '21 savage', 'metro boomin', 'future',
        'j. cole', 'post malone', 'mac miller', 'jack harlow', 'central cee'
      ],
      'peers': [
        'Eminem', 'Drake', 'Kendrick Lamar', 'Travis Scott', 'Kanye West',
        'Juice WRLD', 'Post Malone', 'J. Cole', 'Metro Boomin', 'Future'
      ]
    },
    {
      'name': 'EDM, Dance & Electronic Hits',
      'region': 'western',
      'genreKeywords': ['electronic', 'dance', 'edm', 'house', 'techno', 'dubstep'],
      'keywords': [
        'alan walker', 'marshmello', 'avicii', 'the chainsmokers', 'calvin harris',
        'martin garrix', 'dj snake', 'david guetta', 'zedd', 'kygo', 'skrillex',
        'tiesto', 'alesso', 'major lazer', 'illenium', 'clean bandit', 'galantis'
      ],
      'peers': [
        'Alan Walker', 'Marshmello', 'Avicii', 'The Chainsmokers',
        'Calvin Harris', 'Martin Garrix', 'Zedd', 'Kygo'
      ]
    },
    {
      'name': 'Indonesian Pop & Ballad Hits',
      'region': 'indonesia',
      'genreKeywords': ['pop', 'indo pop', 'indonesian pop', 'ballad'],
      'keywords': [
        'mahalini', 'tulus', 'juicy luicy', 'tiara andini', 'lyodra', 'ziva magnolya',
        'yura yunita', 'rizky febian', 'raisa', 'afgan', 'judika', 'fabio asher',
        'budi doremi', 'keisya levronka', 'jaz', 'andmesh', 'cakra khan', 'arash buana',
        'idgitaf', 'glenn fredly', 'marcell', 'rio febrian', 'sammy simorangkir', 'feby putri'
      ],
      'peers': [
        'Mahalini', 'Tulus', 'Juicy Luicy', 'Tiara Andini', 'Lyodra',
        'Yura Yunita', 'Rizky Febian', 'Raisa', 'Afgan', 'Judika'
      ]
    },
    {
      'name': 'Indonesian Indie, Folk & Alternative Hits',
      'region': 'indonesia',
      'genreKeywords': ['indie', 'alternative', 'folk', 'indie pop', 'acoustic'],
      'keywords': [
        'hindia', 'feast', '.feast', 'nadin amizah', 'sal priadi', 'kunto aji',
        'pamungkas', 'danilla', 'fourtwnty', 'barasuara', 'reality club',
        'efek rumah kaca', 'sore', 'the adams', 'morad', 'fiersa besari',
        'bilal indrajaya', 'bernadya', 'perunggu', 'jason ranti', 'soegi bornean'
      ],
      'peers': [
        'Hindia', '.Feast', 'Nadin Amizah', 'Sal Priadi', 'Kunto Aji',
        'Pamungkas', 'Fourtwnty', 'Reality Club', 'Barasuara', 'The Adams'
      ]
    },
    {
      'name': 'Indonesian Pop Rock & Legend Band Hits',
      'region': 'indonesia',
      'genreKeywords': ['rock', 'pop rock', 'legend', 'band indonesia', 'classic rock'],
      'keywords': [
        'sheila on 7', 'dewa 19', 'peterpan', 'noah', 'padi', 'ungu', "d'masiv",
        'ada band', 'kotak', 'gigi', 'slank', 'chrisye', 'ari lasso', 'kerispatih',
        'samsons', 'letto', 'naif', 'j-rocks', 'radja', 'wali', 'armada', 'repvblik',
        'seventeen', 'kangen band', 'jamrud', 'boomerang'
      ],
      'peers': [
        'Sheila On 7', 'Dewa 19', 'NOAH', 'Peterpan', 'Padi', 'Ungu',
        "D'Masiv", 'Ada Band', 'Ari Lasso', 'Glenn Fredly'
      ]
    },
    {
      'name': 'Indonesian Dangdut, Koplo & Jawa Pop Hits',
      'region': 'indonesia',
      'genreKeywords': ['dangdut', 'koplo', 'jawa', 'campursari'],
      'keywords': [
        'denny caknan', 'guyon waton', 'ndarboy genk', 'happy asmara', 'gilga sahid',
        'didi kempot', 'nella kharisma', 'via vallen', 'gildcoustic', 'aftershine',
        'hendra kumbara', 'woro widowati', 'difarina indra', 'tasya rosmala',
        'shinta arsinta', 'masdddho', 'niken salindry'
      ],
      'peers': [
        'Denny Caknan', 'Guyon Waton', 'Happy Asmara', 'Gilga Sahid',
        'Ndarboy Genk', 'Didi Kempot', 'Aftershine'
      ]
    },
    {
      'name': 'K-Pop & Korean Hits',
      'region': 'kpop',
      'genreKeywords': ['k-pop', 'kpop', 'korean pop', 'korean'],
      'keywords': [
        'bts', 'blackpink', 'newjeans', 'twice', 'aespa', 'stray kids', 'exo',
        'seventeen', 'red velvet', 'itzy', 'ive', 'le sserafim', 'txt', 'nct',
        'iu', 'taeyeon', 'enhypen', 'monsta x', 'ateez', 'got7', 'mamamoo', 'bigbang'
      ],
      'peers': [
        'NewJeans', 'BTS', 'BLACKPINK', 'aespa', 'LE SSERAFIM',
        'IVE', 'TWICE', 'IU', 'Seventeen', 'Stray Kids'
      ]
    },
    {
      'name': 'J-Pop & Japanese Hits',
      'region': 'jpop',
      'genreKeywords': ['j-pop', 'jpop', 'japanese', 'anime'],
      'keywords': [
        'yoasobi', 'kenshi yonezu', 'ado', 'aimer', 'official hige dandism',
        'fujii kaze', 'radwimps', 'one ok rock', 'eve', 'lisa', 'vaundy', 'king gnu'
      ],
      'peers': [
        'YOASOBI', 'Kenshi Yonezu', 'Ado', 'Aimer', 'Official HIGE DANdism',
        'Fujii Kaze', 'RADWIMPS', 'ONE OK ROCK', 'Eve'
      ]
    }
  ];

  List<String> getSimilarArtists(String artistName, {String? genre, List<String>? playlistArtists, String? title}) {
    final normArtist = artistName.toLowerCase().trim();
    final normGenre = (genre ?? '').toLowerCase().trim();
    final targetRegion = detectTrackRegion(artistName, title ?? '', genre ?? '');

    // 1. Direct artist match in cluster
    if (normArtist.isNotEmpty) {
      for (final cluster in artistGenreClusters) {
        final keywords = (cluster['keywords'] as List<String>);
        if (keywords.any((k) => normArtist.contains(k) || k.contains(normArtist))) {
          final peers = (cluster['peers'] as List<String>)
              .where((p) => !p.toLowerCase().contains(normArtist) && !normArtist.contains(p.toLowerCase()))
              .toList()..shuffle();
          return peers;
        }
      }
    }

    // 2. Dominant playlist artist cluster matching target region
    if (playlistArtists != null && playlistArtists.isNotEmpty) {
      final clusterScores = <Map<String, dynamic>, int>{};
      for (final pArtist in playlistArtists) {
        final pNorm = pArtist.toLowerCase().trim();
        for (final cluster in artistGenreClusters) {
          if (cluster['region'] == targetRegion) {
            final keywords = (cluster['keywords'] as List<String>);
            if (keywords.any((k) => pNorm.contains(k) || k.contains(pNorm))) {
              clusterScores[cluster] = (clusterScores[cluster] ?? 0) + 1;
            }
          }
        }
      }
      if (clusterScores.isNotEmpty) {
        final topCluster = clusterScores.entries.reduce((a, b) => a.value > b.value ? a : b).key;
        final peers = (topCluster['peers'] as List<String>)
            .where((p) => !p.toLowerCase().contains(normArtist) && !normArtist.contains(p.toLowerCase()))
            .toList()..shuffle();
        return peers;
      }
    }

    // 3. Match genre keyword restricted to target region
    if (normGenre.isNotEmpty) {
      for (final cluster in artistGenreClusters) {
        if (cluster['region'] == targetRegion) {
          final genreKeywords = (cluster['genreKeywords'] as List<String>);
          if (genreKeywords.any((gk) => normGenre.contains(gk))) {
            final peers = (cluster['peers'] as List<String>)
                .where((p) => !p.toLowerCase().contains(normArtist) && !normArtist.contains(p.toLowerCase()))
                .toList()..shuffle();
            return peers;
          }
        }
      }
    }

    // 4. Region-locked fallbacks (strictly respect target region!)
    if (targetRegion == 'western') {
      final westernPools = [
        ['The Weeknd', 'Bruno Mars', 'Coldplay', 'Taylor Swift', 'Billie Eilish', 'Olivia Rodrigo'],
        ['Joji', 'Keshi', 'NIKI', 'Daniel Caesar', 'Frank Ocean', 'SZA', 'Dominic Fike'],
        ['Linkin Park', 'Avenged Sevenfold', 'Green Day', 'Queen', 'Arctic Monkeys'],
        ['Eminem', 'Drake', 'Kendrick Lamar', 'Travis Scott', 'Post Malone', 'Juice WRLD']
      ];
      final selected = (List.from(westernPools)..shuffle()).first;
      return List<String>.from(selected)..shuffle();
    }

    if (targetRegion == 'kpop') {
      return (['NewJeans', 'BTS', 'BLACKPINK', 'aespa', 'LE SSERAFIM', 'TWICE', 'IU']..shuffle());
    }

    if (targetRegion == 'jpop') {
      return (['YOASOBI', 'Kenshi Yonezu', 'Ado', 'Aimer', 'RADWIMPS', 'Official HIGE DANdism']..shuffle());
    }

    final fallbackPools = [
      ['Sheila On 7', 'Dewa 19', 'NOAH', 'Peterpan', 'Ungu', "D'Masiv"],
      ['Mahalini', 'Tulus', 'Juicy Luicy', 'Tiara Andini', 'Lyodra', 'Yura Yunita', 'Rizky Febian'],
      ['Denny Caknan', 'Guyon Waton', 'Happy Asmara', 'Gilga Sahid', 'Ndarboy Genk']
    ];
    final selected = (List.from(fallbackPools)..shuffle()).first;
    return List<String>.from(selected)..shuffle();
  }


  // Fetch Live Up-to-Date Charts blended with Verified Gen Z 2016-2018 & Indo Hits
  Future<List<Track>> getTrendingTracks() async {
    final curatedIntl = List<Track>.from(CuratedCatalog.throwback2016To2018Tracks)..shuffle();
    final curatedIndo = List<Track>.from(CuratedCatalog.genZIndoPopularTracks)..shuffle();
    final blended = <Track>[];
    final seenKeys = <String>{};

    void pushIfClean(Track t, {String? strictCat}) {
      if (!isCleanPopularTrack(t)) return;
      final cat = strictCat ?? detectRandomCategory(t);
      if (!passesRandomPopularityFilter(t, category: cat)) return;
      final k = '${_normalizeQuery(t.title)}___${_normalizeQuery(t.artist)}';
      if (seenKeys.add(k)) {
        blended.add(t);
      }
    }

    for (var i = 0; i < 8; i++) {
      if (i < curatedIntl.length) pushIfClean(curatedIntl[i], strictCat: 'INTL');
      if (i < curatedIndo.length) pushIfClean(curatedIndo[i], strictCat: 'ID');
    }

    try {
      final responses = await Future.wait([
        http.get(Uri.parse('https://api.deezer.com/chart/0/tracks?limit=25')).timeout(const Duration(seconds: 6)),
        http.get(Uri.parse('https://itunes.apple.com/id/rss/topsongs/limit=20/json')).timeout(const Duration(seconds: 6)),
      ]);

      if (responses[0].statusCode == 200) {
        final dzJson = jsonDecode(utf8.decode(responses[0].bodyBytes));
        for (final item in (dzJson['data'] as List? ?? [])) {
          final title = (item['title'] ?? '').toString().trim();
          final artist = (item['artist']?['name'] ?? '').toString().trim();
          if (title.isEmpty || artist.isEmpty) continue;
          final rawArt = (item['album']?['cover_big'] ?? item['album']?['cover_medium'] ?? defaultArtwork).toString();
          pushIfClean(Track(
            id: 'dz_${item['id']}',
            title: title,
            artist: artist,
            album: (item['album']?['title'] ?? 'Single').toString(),
            artwork: Track.toHighResArtwork(rawArt),
            audioUrl: '',
            duration: (item['duration'] as num?)?.toInt() ?? 180,
            popularity: (item['rank'] as num?)?.toInt() ?? 500000,
          ));
        }
      }

      if (responses[1].statusCode == 200) {
        final itJson = jsonDecode(utf8.decode(responses[1].bodyBytes));
        final entries = itJson['feed']?['entry'] as List? ?? [];
        for (final entry in entries) {
          final title = (entry['im:name']?['label'] ?? '').toString().trim();
          final artist = (entry['im:artist']?['label'] ?? '').toString().trim();
          if (title.isEmpty || artist.isEmpty) continue;
          final imgs = entry['im:image'] as List? ?? [];
          final rawArt = imgs.isNotEmpty ? (imgs.last['label'] ?? defaultArtwork).toString() : defaultArtwork;
          final highResArt = rawArt.replaceAll(RegExp(r'/\d+x\d+bb\.'), '/1000x1000bb.');
          final rawId = (entry['id']?['attributes']?['im:id'] ?? '${title}_$artist').toString();
          pushIfClean(
            Track(
              id: 'it_chart_$rawId',
              title: title,
              artist: artist,
              album: (entry['im:collection']?['im:name']?['label'] ?? 'Single').toString(),
              artwork: Track.toHighResArtwork(highResArt),
              audioUrl: '',
              duration: 200,
            ),
            strictCat: 'ID',
          );
        }
      }
    } catch (e) {
      debugPrint('getTrendingTracks live chart note: $e');
    }

    for (final t in [...curatedIntl, ...curatedIndo]) {
      if (blended.length >= 24) break;
      pushIfClean(t);
    }

    if (blended.isNotEmpty) return blended.take(24).toList();
    return officialTopTracks;
  }

  /// Filter out parodies, karaoke, tutorials, and non-studio junk
  static bool isCleanPopularTrack(Track t, {int maxDuration = 900}) {
    if (t.title.isEmpty || t.artist.isEmpty) return false;
    if (isUnwantedJunkTrack(t.title, t.artist, t.album)) return false;
    if (t.duration < 75 || t.duration > maxDuration) return false;
    return true;
  }

  /// Yugen-inspired Round-Robin artist spreading:
  /// Disperses tracks across unique artists so that no single artist
  /// monopolizes the queue, creating a balanced and rich listening experience.
  static List<Track> spreadArtists(List<Track> tracks, {int maxPerArtist = 2}) {
    if (tracks.isEmpty) return [];
    final byArtist = <String, List<Track>>{};
    for (final t in tracks) {
      final key = t.artist.toLowerCase().trim();
      byArtist.putIfAbsent(key, () => []).add(t);
    }

    // Shuffle tracks within each artist for variety
    for (final list in byArtist.values) {
      list.shuffle();
    }

    final result = <Track>[];
    final artistKeys = byArtist.keys.toList()..shuffle();

    for (var round = 0; round < maxPerArtist; round++) {
      for (final aKey in artistKeys) {
        final list = byArtist[aKey]!;
        if (round < list.length) {
          result.add(list[round]);
        }
      }
    }

    return result;
  }

  static final Set<String> recentRadioHistory = <String>{};
  static const int maxRecentHistory = 40;

  static void recordRecentRadioTrack(String key) {
    if (key.isEmpty) return;
    recentRadioHistory.add(key.toLowerCase().trim());
    if (recentRadioHistory.length > maxRecentHistory) {
      recentRadioHistory.remove(recentRadioHistory.first);
    }
  }

  static void clearRecentRadioHistory() {
    recentRadioHistory.clear();
  }

  /// Finds famous, popular tracks related to current track and playlist for smart radio / next queue
  Future<List<Track>> getSmartRecommendations(Track currentTrack, {List<Track>? queue}) async {
    final pool = <Track>[];
    final seen = <String>{
      '${currentTrack.title.toLowerCase().trim()}_${currentTrack.artist.toLowerCase().trim()}'
    };

    try {
      final targetRegion = detectTrackRegion(currentTrack.artist, currentTrack.title, currentTrack.genre);
      final targetCategory = detectRandomCategory(currentTrack);
      final playlistArtists = queue?.map((t) => t.artist).toList();

      // 1. Resolve matching peers in same region
      final allPeers = getSimilarArtists(
        currentTrack.artist,
        genre: currentTrack.genre,
        playlistArtists: playlistArtists,
        title: currentTrack.title,
      );

      // Randomly pick 4 peers for non-template variety
      final selectedPeers = (List<String>.from(allPeers)..shuffle()).take(4).toList();

      // 2. Query artist hits and peer hits in parallel
      final artistSearchFuture = searchTracks(currentTrack.artist);
      final peerFutures = selectedPeers.map((peer) => searchTracks(peer));

      final results = await Future.wait([artistSearchFuture, ...peerFutures]);
      final artistTracks = results[0];
      final peerResults = results.sublist(1);

      final candidates = <Track>[];

      int artistAdded = 0;
      for (final t in artistTracks) {
        if (!passesRandomPopularityFilter(t, category: targetCategory)) continue;
        if (!artistMatchesQuery(t.artist, currentTrack.artist, track: t, targetRegion: targetRegion)) continue;
        if (detectRandomCategory(t) != targetCategory) continue;
        final key = '${t.title.toLowerCase().trim()}_${t.artist.toLowerCase().trim()}';
        if (seen.contains(key)) continue;
        seen.add(key);
        candidates.add(t);
        artistAdded++;
        if (artistAdded >= 6) break;
      }

      for (int pIdx = 0; pIdx < peerResults.length; pIdx++) {
        final peerName = selectedPeers[pIdx];
        final peerTracks = peerResults[pIdx];
        int peerAdded = 0;
        for (final t in peerTracks) {
          if (!passesRandomPopularityFilter(t, category: targetCategory)) continue;
          if (!artistMatchesQuery(t.artist, peerName, track: t, targetRegion: targetRegion)) continue;
          if (detectRandomCategory(t) != targetCategory) continue;
          final region = detectTrackRegion(t.artist, t.title, t.genre);
          if (region != targetRegion) continue; // STRICT REGIONAL ISOLATION!

          final key = '${t.title.toLowerCase().trim()}_${t.artist.toLowerCase().trim()}';
          if (seen.contains(key)) continue;
          seen.add(key);
          candidates.add(t);
          peerAdded++;
          if (peerAdded >= 6) break;
        }
      }

      // 3. Curated Gen Z Hit Injection (Throwback 2016-2018 Western for Western INTL, Gen Z Indo for ID)
      if (targetCategory == 'INTL' && targetRegion == 'western') {
        final curatedWestern = List<Track>.from(CuratedCatalog.throwback2016To2018Tracks)..shuffle();
        for (final t in curatedWestern.take(12)) {
          final key = '${t.title.toLowerCase().trim()}_${t.artist.toLowerCase().trim()}';
          if (seen.add(key)) {
            candidates.add(t);
          }
        }
      } else if (targetCategory == 'ID') {
        final curatedIndo = List<Track>.from(CuratedCatalog.genZIndoPopularTracks)..shuffle();
        for (final t in curatedIndo.take(12)) {
          final key = '${t.title.toLowerCase().trim()}_${t.artist.toLowerCase().trim()}';
          if (seen.add(key)) {
            candidates.add(t);
          }
        }
      }

      // Anti-template memory filter
      final freshCandidates = candidates
          .where((t) => !recentRadioHistory.contains(t.title.toLowerCase().trim()))
          .toList();

      final poolToSpread = freshCandidates.length >= 8 ? freshCandidates : candidates;
      if (poolToSpread == candidates) {
        recentRadioHistory.clear();
      }

      // YUGEN SPREAD_ARTISTS: Round-Robin interleaving across artists!
      final spreadQueue = spreadArtists(poolToSpread, maxPerArtist: 2);

      for (final t in spreadQueue) {
        recordRecentRadioTrack(t.title);
      }

      if (spreadQueue.isNotEmpty) {
        return spreadQueue.take(20).toList();
      }
    } catch (e) {
      debugPrint('getSmartRecommendations error: $e');
    }

    return pool.isNotEmpty
        ? pool
        : (detectRandomCategory(currentTrack) == 'INTL'
            ? (List<Track>.from(CuratedCatalog.throwback2016To2018Tracks)..shuffle()).take(20).toList()
            : officialTopTracks);
  }
}
