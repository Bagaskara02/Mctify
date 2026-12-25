import 'package:flutter/material.dart';
import '../models/audio_quality.dart';
import '../services/audio_player_manager.dart';
import '../theme/app_theme.dart';

class AudioQualityModal extends StatelessWidget {
  final AudioPlayerManager player;

  const AudioQualityModal({
    super.key,
    required this.player,
  });

  static void show(BuildContext context, AudioPlayerManager player) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      builder: (_) => AudioQualityModal(player: player),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: player,
      builder: (context, _) {
        final current = player.audioQuality;
        final size = MediaQuery.sizeOf(context);
        final isTablet = size.width >= 600;
        final isLandscape = size.width >= 600 && size.width > size.height;

        Widget buildOptionCard(AudioQuality q) {
          final isSelected = current == q;
          final isLossless = q == AudioQuality.lossless;
          final accent = isLossless ? const Color(0xFFF59E0B) : AppTheme.primaryAzure;

          return InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () {
              player.setAudioQuality(q);
              Navigator.pop(context);
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  backgroundColor: const Color(0xFF242424),
                  content: Text(
                    'Kualitas diatur: ${q.label} (${q.bitrate})',
                    style: const TextStyle(color: Colors.white),
                  ),
                  duration: const Duration(seconds: 2),
                ),
              );
            },
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: isSelected ? accent.withValues(alpha: 0.14) : Colors.white.withValues(alpha: 0.03),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: isSelected
                      ? accent.withValues(alpha: 0.6)
                      : (isLossless
                          ? accent.withValues(alpha: 0.25)
                          : Colors.white.withValues(alpha: 0.07)),
                  width: isSelected ? 1.2 : 1.0,
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Icon(
                      isSelected ? Icons.radio_button_checked : Icons.radio_button_off,
                      color: isSelected ? accent : Colors.white38,
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: Text(
                                q.label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: isSelected ? Colors.white : Colors.white70,
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13.5,
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                gradient: isLossless
                                    ? const LinearGradient(colors: [Color(0xFFF59E0B), Color(0xFFFBBF24)])
                                    : null,
                                color: isLossless
                                    ? null
                                    : (isSelected ? AppTheme.primaryAzure : Colors.white12),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                q.bitrate,
                                style: TextStyle(
                                  color: (isSelected || isLossless) ? Colors.black : Colors.white70,
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          q.description,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: AppTheme.textMuted, fontSize: 11, height: 1.3),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          );
        }

        final qualityCards = AudioQuality.values.map(buildOptionCard).toList();

        return Padding(
          padding: EdgeInsets.only(
            left: isTablet ? 20 : 0,
            right: isTablet ? 20 : 0,
            bottom: isTablet ? 20 : 0,
          ),
          child: Align(
            alignment: isTablet ? Alignment.center : Alignment.bottomCenter,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: isLandscape ? 660 : 560,
                maxHeight: size.height * 0.88,
              ),
              child: Container(
                decoration: BoxDecoration(
                  color: const Color(0xFF161820),
                  borderRadius: isTablet
                      ? BorderRadius.circular(24)
                      : const BorderRadius.vertical(top: Radius.circular(24)),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.12)),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.55),
                      blurRadius: 32,
                      offset: const Offset(0, 12),
                    ),
                  ],
                ),
                child: SafeArea(
                  top: false,
                  child: SingleChildScrollView(
                    physics: const BouncingScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(20, 12, 20, 18),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Center(
                          child: Container(
                            width: 36,
                            height: 4,
                            decoration: BoxDecoration(
                              color: Colors.white24,
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            const Icon(Icons.high_quality, color: AppTheme.primaryAzure, size: 24),
                            const SizedBox(width: 10),
                            const Expanded(
                              child: Text(
                                'Kualitas Audio Streaming',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
                              ),
                            ),
                            IconButton(
                              onPressed: () => Navigator.pop(context),
                              icon: const Icon(Icons.close_rounded, color: Colors.white60, size: 22),
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Pilih bitrate audio sesuai preferensi kuota dan kecepatan jaringanmu.',
                          style: TextStyle(color: AppTheme.textMuted, fontSize: 12),
                        ),
                        const SizedBox(height: 12),
                        const Divider(color: Colors.white12, height: 1),
                        const SizedBox(height: 12),
                        if (isLandscape)
                          Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              for (int i = 0; i < qualityCards.length; i += 2) ...[
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(child: qualityCards[i]),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: i + 1 < qualityCards.length
                                          ? qualityCards[i + 1]
                                          : const SizedBox.shrink(),
                                    ),
                                  ],
                                ),
                                if (i + 2 < qualityCards.length) const SizedBox(height: 10),
                              ],
                            ],
                          )
                        else
                          Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              for (int i = 0; i < qualityCards.length; i++) ...[
                                qualityCards[i],
                                if (i + 1 < qualityCards.length) const SizedBox(height: 8),
                              ],
                            ],
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
