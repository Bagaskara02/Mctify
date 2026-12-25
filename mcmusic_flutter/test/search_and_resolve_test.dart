import 'package:flutter_test/flutter_test.dart';
import 'package:mcmusic_flutter/services/music_api_service.dart';

void main() {
  group('MusicApiService direct YT Music helpers', () {
    test('parseDurationSeconds parses both colon and Indonesian dot separators', () {
      expect(MusicApiService.parseDurationSeconds('4:18'), 258);
      expect(MusicApiService.parseDurationSeconds('4.18'), 258);
      expect(MusicApiService.parseDurationSeconds('0:09'), 9);
      expect(MusicApiService.parseDurationSeconds('1:02:05'), 3725);
      expect(MusicApiService.parseDurationSeconds('1.02.05'), 3725);
      expect(MusicApiService.parseDurationSeconds('invalid'), isNull);
      expect(MusicApiService.parseDurationSeconds('3:99'), isNull);
      expect(MusicApiService.parseDurationSeconds(''), isNull);
    });

    test('upgradeYtThumbUrl upgrades googleusercontent thumbnails to 544x544', () {
      expect(
        MusicApiService.upgradeYtThumbUrl(
          'https://lh3.googleusercontent.com/abc=w120-h120-l90-rj',
          'FRtXs73iICo',
        ),
        'https://lh3.googleusercontent.com/abc=w544-h544-l90-rj',
      );
      expect(
        MusicApiService.upgradeYtThumbUrl('', 'FRtXs73iICo'),
        'https://i.ytimg.com/vi/FRtXs73iICo/hqdefault.jpg',
      );
    });

    test('sanitizeSearchTitle strips soundtrack, feat, and edition clutter', () {
      expect(
        MusicApiService.sanitizeSearchTitle(
          'It Will Rain (From The Twilight Saga: Breaking Dawn - Part 1)',
        ),
        'It Will Rain',
      );
      expect(
        MusicApiService.sanitizeSearchTitle('Stay (feat. Justin Bieber) - Single'),
        'Stay',
      );
      expect(
        MusicApiService.sanitizeSearchTitle('Yellow - Remastered 2020'),
        'Yellow',
      );
      expect(
        MusicApiService.sanitizeSearchTitle('Die With A Smile [with Bruno Mars]'),
        'Die With A Smile',
      );
    });
  });

  group('Direct WEB_REMIX studio resolution (live network check)', () {
    test('resolves "It Will Rain" by Bruno Mars without Netlify', () async {
      final api = MusicApiService();
      final vid = await api.resolveVideoId(
        'It Will Rain (From The Twilight Saga: Breaking Dawn - Part 1)',
        'Bruno Mars',
        258,
      );
      // Should resolve directly via WEB_REMIX to a valid 11-char videoId (studio ATV FRtXs73iICo expected)
      expect(vid, isNotNull);
      expect(vid!.length, 11);

      // Honoring excludeVideoIds must return a distinct alternate candidate
      final altVid = await api.resolveVideoId(
        'It Will Rain',
        'Bruno Mars',
        258,
        {vid},
      );
      expect(altVid, isNotNull);
      expect(altVid, isNot(equals(vid)));
    }, timeout: const Timeout(Duration(seconds: 25)));
  });
}
