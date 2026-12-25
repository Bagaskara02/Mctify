import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mcmusic_flutter/models/track.dart';
import 'package:mcmusic_flutter/services/audio_player_manager.dart';
import 'package:mcmusic_flutter/utils/responsive_layout.dart';
import 'package:mcmusic_flutter/widgets/audio_quality_modal.dart';
import 'package:mcmusic_flutter/widgets/fullscreen_player.dart';
import 'package:mcmusic_flutter/widgets/sleep_timer_modal.dart';
import 'package:mcmusic_flutter/widgets/tactile_scale_tap.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('ResponsiveLayout breakpoints', () {
    test('Phone portrait (390x844)', () {
      expect(ResponsiveLayout.horizontalPadding(390), 16);
      expect(ResponsiveLayout.quickGridColumns(390), 2);
      expect(ResponsiveLayout.cardGridColumns(390), 2);
      expect(ResponsiveLayout.genreGridColumns(390), 2);
      expect(ResponsiveLayout.useSideBySidePlayer(const Size(390, 844)), isFalse);
    });

    test('iPad Mini portrait (744x1133 & 768x1024)', () {
      for (final w in [744.0, 768.0]) {
        expect(ResponsiveLayout.horizontalPadding(w), 24);
        expect(ResponsiveLayout.quickGridColumns(w), 3);
        expect(ResponsiveLayout.cardGridColumns(w), 3);
        expect(ResponsiveLayout.genreGridColumns(w), 3);
      }
      expect(ResponsiveLayout.useSideBySidePlayer(const Size(744, 1133)), isFalse);
      expect(ResponsiveLayout.useSideBySidePlayer(const Size(768, 1024)), isFalse);
    });

    test('iPad Air portrait & landscape (820x1180 & 1180x820)', () {
      expect(ResponsiveLayout.horizontalPadding(820), 24);
      expect(ResponsiveLayout.quickGridColumns(820), 3);
      expect(ResponsiveLayout.cardGridColumns(820), 3);
      expect(ResponsiveLayout.useSideBySidePlayer(const Size(820, 1180)), isFalse);

      expect(ResponsiveLayout.horizontalPadding(1180), 32);
      expect(ResponsiveLayout.quickGridColumns(1180), 4);
      expect(ResponsiveLayout.cardGridColumns(1180), 5);
      expect(ResponsiveLayout.genreGridColumns(1180), 4);
      expect(ResponsiveLayout.useSideBySidePlayer(const Size(1180, 820)), isTrue);
    });

    test('iPad Pro 11" portrait (834x1194) & 12.9" portrait/landscape (1024x1366 & 1366x1024)', () {
      expect(ResponsiveLayout.quickGridColumns(834), 3);
      expect(ResponsiveLayout.cardGridColumns(834), 3);

      expect(ResponsiveLayout.horizontalPadding(1024), 32);
      expect(ResponsiveLayout.quickGridColumns(1024), 4);
      expect(ResponsiveLayout.cardGridColumns(1024), 4);
      expect(ResponsiveLayout.useSideBySidePlayer(const Size(1024, 1366)), isTrue);

      expect(ResponsiveLayout.maxContentWidth(1366), 1240);
      expect(ResponsiveLayout.cardGridColumns(1366), 5);
      expect(ResponsiveLayout.useSideBySidePlayer(const Size(1366, 1024)), isTrue);
    });
  });

  group('TactileScaleTap widget', () {
    testWidgets('renders child and triggers onTap callback', (tester) async {
      var tapped = false;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: TactileScaleTap(
              onTap: () => tapped = true,
              child: const Text('Tap me'),
            ),
          ),
        ),
      );

      expect(find.text('Tap me'), findsOneWidget);
      await tester.tap(find.text('Tap me'));
      await tester.pumpAndSettle();
      expect(tapped, isTrue);
    });
  });

  group('Horizontal tablet modal overflow guards', () {
    testWidgets('AudioQualityModal renders with zero overflow at 1024x600 and 1180x820',
        (tester) async {
      SharedPreferences.setMockInitialValues({});
      final player = AudioPlayerManager();
      addTearDown(player.dispose);

      for (final size in [const Size(1024, 600), const Size(1180, 820)]) {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: AudioQualityModal(player: player),
            ),
          ),
        );
        await tester.pump(const Duration(milliseconds: 200));
        expect(find.text('Kualitas Audio Streaming'), findsOneWidget);
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('SleepTimerModal renders with zero overflow at 1024x600 and 1180x820',
        (tester) async {
      SharedPreferences.setMockInitialValues({});
      final player = AudioPlayerManager();
      addTearDown(player.dispose);

      for (final size in [const Size(1024, 600), const Size(1180, 820)]) {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: SleepTimerModal(player: player),
            ),
          ),
        );
        await tester.pump(const Duration(milliseconds: 200));
        expect(find.text('Pengatur Waktu Tidur'), findsOneWidget);
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets(
      'FullscreenPlayer landscape dashboard renders with zero overflow and switches tabs at 1024x600 and 1180x820',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        final player = AudioPlayerManager();
        addTearDown(player.dispose);

        final demoTrack = Track(
          id: 'test-1',
          videoId: 'FRtXs73iICo',
          title: 'It Will Rain',
          artist: 'Bruno Mars',
          album: 'It Will Rain - Single',
          artwork: '',
          duration: 258,
        );
        final nextTrack = Track(
          id: 'test-2',
          videoId: 'kPa7bsKwL-c',
          title: 'Die With A Smile',
          artist: 'Lady Gaga & Bruno Mars',
          album: 'Die With A Smile',
          artwork: '',
          duration: 251,
        );
        player.setQueueStateForTest(
          currentTrack: demoTrack,
          queue: [demoTrack, nextTrack],
          currentQueueIndex: 0,
          isPlaying: true,
        );

        for (final size in [const Size(1024, 600), const Size(1180, 820)]) {
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          await tester.pumpWidget(
            MaterialApp(
              home: Scaffold(
                body: FullscreenPlayer(
                  player: player,
                  isLiked: true,
                  onToggleLike: () {},
                ),
              ),
            ),
          );
          await tester.pump(const Duration(milliseconds: 200));
          expect(find.text('Lirik Live'), findsOneWidget);
          expect(find.textContaining('Antrean'), findsOneWidget);
          expect(tester.takeException(), isNull);

          // Switch to Antrean tab and verify upcoming track displays cleanly
          await tester.tap(find.textContaining('Antrean'));
          await tester.pump(const Duration(milliseconds: 200));
          expect(find.text('Die With A Smile'), findsOneWidget);
          expect(tester.takeException(), isNull);

          // Switch back to Lirik Live tab
          await tester.tap(find.text('Lirik Live'));
          await tester.pump(const Duration(milliseconds: 200));
          expect(tester.takeException(), isNull);
        }
      },
    );
  });
}
