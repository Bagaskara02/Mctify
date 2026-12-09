import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/track.dart';
import '../services/audio_player_manager.dart';
import '../services/curated_catalog.dart';
import '../services/music_api_service.dart';
import '../services/storage_service.dart';
import '../widgets/optimized_image.dart';

class WrappedView extends StatefulWidget {
  final AudioPlayerManager player;

  const WrappedView({
    super.key,
    required this.player,
  });

  @override
  State<WrappedView> createState() => _WrappedViewState();
}

class _WrappedViewState extends State<WrappedView> {
  final StorageService _storage = StorageService();
  final PageController _pageController = PageController();
  int _currentSlide = 0;
  bool _isLoading = true;
  Map<String, dynamic> _stats = {};

  static const int _totalSlides = 5;

  @override
  void initState() {
    super.initState();
    _loadStats();
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  Future<void> _loadStats() async {
    final s = await _storage.getWrappedStats();
    final List<Track> rawSongs = List<Track>.from(s['topSongs'] as List? ?? []);
    if (rawSongs.isEmpty) {
      s['topSongs'] = CuratedCatalog.throwback2016To2018Tracks.take(5).toList();
      s['topArtists'] = [
        {'name': 'The Chainsmokers', 'plays': 18, 'artwork': CuratedCatalog.throwbackCollageCovers[0]},
        {'name': 'Bruno Mars', 'plays': 14, 'artwork': CuratedCatalog.throwbackCollageCovers[1]},
        {'name': 'Ed Sheeran', 'plays': 11, 'artwork': CuratedCatalog.throwbackCollageCovers[2]},
        {'name': 'The Weeknd', 'plays': 9, 'artwork': CuratedCatalog.throwbackCollageCovers[3]},
        {'name': 'Dua Lipa', 'plays': 7, 'artwork': CuratedCatalog.throwback2016To2018Tracks[21].artwork},
      ];
      s['totalMinutes'] = 1420;
    }
    if (mounted) {
      setState(() {
        _stats = s;
        _isLoading = false;
      });
    }
  }

  void _goNext() {
    if (_currentSlide < _totalSlides - 1) {
      HapticFeedback.selectionClick();
      _pageController.nextPage(duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
    }
  }

  void _goPrev() {
    if (_currentSlide > 0) {
      HapticFeedback.selectionClick();
      _pageController.previousPage(duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
    }
  }

  @override
  Widget build(BuildContext context) {
    final topSongs = List<Track>.from(_stats['topSongs'] as List? ?? []);
    final topArtists = List<Map<String, dynamic>>.from(_stats['topArtists'] as List? ?? []);
    final totalMinutes = (_stats['totalMinutes'] as int?) ?? 0;
    final topGenre = (_stats['topGenre'] ?? 'Pop Hits').toString();
    final listeningAge = (_stats['listeningAge'] as int?) ?? 22;
    final soundTown = (_stats['soundTown'] as Map<String, dynamic>?) ?? {'city': 'Jakarta Selatan', 'country': 'Indonesia'};
    final personalityTitle = (_stats['personalityTitle'] ?? 'The Midnight Curator').toString();
    final personalityDesc = (_stats['personalityDesc'] ?? '').toString();

    return Scaffold(
      backgroundColor: const Color(0xFF0E0D15),
      body: SafeArea(
        child: Column(
          children: [
            // Top Progress Bars + Close
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 12, 8),
              child: Column(
                children: [
                  Row(
                    children: List.generate(_totalSlides, (idx) {
                      return Expanded(
                        child: Container(
                          height: 3,
                          margin: const EdgeInsets.symmetric(horizontal: 2.5),
                          decoration: BoxDecoration(
                            color: idx <= _currentSlide ? const Color(0xFFA1A2F7) : Colors.white24,
                            borderRadius: BorderRadius.circular(3),
                          ),
                        ),
                      );
                    }),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: const [
                          Icon(Icons.auto_awesome, color: Color(0xFFCDF564), size: 18),
                          SizedBox(width: 6),
                          Text(
                            'McTify 2026 Wrapped',
                            style: TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w900,
                              fontSize: 15,
                            ),
                          ),
                        ],
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded, color: Colors.white),
                        onPressed: () => Navigator.pop(context),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // Story Card Slides
            Expanded(
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator(color: Color(0xFFA1A2F7)))
                  : PageView(
                      controller: _pageController,
                      onPageChanged: (idx) => setState(() => _currentSlide = idx),
                      children: [
                        // Slide 1: Cover & Total Listening Minutes
                        _buildCardShell(
                          badge: '2026 REKAP',
                          accent: const Color(0xFFA1A2F7),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              const Text(
                                'Perjalanan Musikmu\ndi 2026',
                                textAlign: TextAlign.center,
                                style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w900, height: 1.15),
                              ),
                              const SizedBox(height: 28),
                              Text(
                                '$totalMinutes',
                                style: const TextStyle(color: Color(0xFFCDF564), fontSize: 64, fontWeight: FontWeight.w900, letterSpacing: -2),
                              ),
                              const Text(
                                'Menit Mendengarkan',
                                style: TextStyle(color: Colors.white70, fontSize: 16, fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 24),
                              Text(
                                'Genre utama: $topGenre',
                                style: const TextStyle(color: Color(0xFFA1A2F7), fontSize: 14, fontWeight: FontWeight.w800),
                              ),
                            ],
                          ),
                        ),

                        // Slide 2: Top Artists
                        _buildCardShell(
                          badge: 'TOP ARTIS 2026',
                          accent: const Color(0xFFFF7AD9),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Artis Paling Sering\nKamu Putar',
                                style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900, height: 1.15),
                              ),
                              const SizedBox(height: 18),
                              ...List.generate(topArtists.length, (i) {
                                final a = topArtists[i];
                                final art = (a['artwork'] ?? '').toString();
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 12),
                                  child: Row(
                                    children: [
                                      SizedBox(
                                        width: 24,
                                        child: Text('#${i + 1}', style: const TextStyle(color: Color(0xFFFF7AD9), fontWeight: FontWeight.w900, fontSize: 16)),
                                      ),
                                      ClipOval(
                                        child: OptimizedImage(
                                          imageUrl: art.isNotEmpty ? art : MusicApiService.defaultArtwork,
                                          width: 46,
                                          height: 46,
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(a['name']?.toString() ?? '', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15)),
                                            Text('${a['plays']} putaran', style: const TextStyle(color: Colors.white60, fontSize: 12)),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                );
                              }),
                            ],
                          ),
                        ),

                        // Slide 3: Top Songs (Tap to play)
                        _buildCardShell(
                          badge: 'TOP LAGU 2026',
                          accent: const Color(0xFFCDF564),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Lagu Andalanmu',
                                style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                'Ketuk lagu untuk langsung memutar',
                                style: TextStyle(color: Colors.white60, fontSize: 12),
                              ),
                              const SizedBox(height: 16),
                              ...List.generate(topSongs.length, (i) {
                                final t = topSongs[i];
                                return ListTile(
                                  contentPadding: EdgeInsets.zero,
                                  leading: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      SizedBox(
                                        width: 22,
                                        child: Text('${i + 1}', style: const TextStyle(color: Color(0xFFCDF564), fontWeight: FontWeight.w900, fontSize: 16)),
                                      ),
                                      const SizedBox(width: 8),
                                      OptimizedImage(imageUrl: t.artwork, width: 46, height: 46, borderRadius: BorderRadius.circular(8)),
                                    ],
                                  ),
                                  title: Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14)),
                                  subtitle: Text(t.artist, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white60, fontSize: 12)),
                                  trailing: const Icon(Icons.play_circle_fill, color: Color(0xFFCDF564)),
                                  onTap: () => widget.player.playTrack(t, topSongs),
                                );
                              }),
                            ],
                          ),
                        ),

                        // Slide 4: Sound Town & Listening Age
                        _buildCardShell(
                          badge: 'SOUND TOWN & USIA',
                          accent: const Color(0xFF60A5FA),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              const Text('Usia Mendengarkanmu', style: TextStyle(color: Colors.white70, fontSize: 14, fontWeight: FontWeight.w700)),
                              const SizedBox(height: 6),
                              Text('$listeningAge Tahun', style: const TextStyle(color: Color(0xFF60A5FA), fontSize: 44, fontWeight: FontWeight.w900)),
                              const SizedBox(height: 28),
                              const Text('Sound Town Kamu', style: TextStyle(color: Colors.white70, fontSize: 14, fontWeight: FontWeight.w700)),
                              const SizedBox(height: 6),
                              Text(
                                '${soundTown['city']}',
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: Colors.white, fontSize: 30, fontWeight: FontWeight.w900),
                              ),
                              Text(
                                '${soundTown['country']}',
                                style: const TextStyle(color: Color(0xFFA1A2F7), fontSize: 15, fontWeight: FontWeight.w700),
                              ),
                            ],
                          ),
                        ),

                        // Slide 5: Personality Finale
                        _buildCardShell(
                          badge: 'KEPRIBADIAN MUSIK',
                          accent: const Color(0xFFA1A2F7),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              const Icon(Icons.auto_awesome, color: Color(0xFFA1A2F7), size: 52),
                              const SizedBox(height: 18),
                              Text(
                                personalityTitle,
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: Color(0xFFCDF564), fontSize: 28, fontWeight: FontWeight.w900),
                              ),
                              const SizedBox(height: 12),
                              Text(
                                personalityDesc,
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: Colors.white70, fontSize: 14, height: 1.5),
                              ),
                              const SizedBox(height: 28),
                              ElevatedButton.icon(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFFA1A2F7),
                                  foregroundColor: Colors.black,
                                  shape: const StadiumBorder(),
                                  padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
                                ),
                                onPressed: () {
                                  final shuffled = List<Track>.from(CuratedCatalog.throwback2016To2018Tracks)..shuffle();
                                  widget.player.playTrack(shuffled.first, shuffled);
                                },
                                icon: const Icon(Icons.play_arrow_rounded),
                                label: const Text('Putar Throwback 2016 - 2018', style: TextStyle(fontWeight: FontWeight.w900)),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
            ),

            // Bottom Navigation Controls
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  TextButton.icon(
                    onPressed: _currentSlide > 0 ? _goPrev : null,
                    icon: const Icon(Icons.arrow_back_rounded, size: 18),
                    label: const Text('Sebelumnya'),
                    style: TextButton.styleFrom(foregroundColor: Colors.white70),
                  ),
                  Text(
                    '${_currentSlide + 1} / $_totalSlides',
                    style: const TextStyle(color: Colors.white54, fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                  ElevatedButton.icon(
                    onPressed: _currentSlide < _totalSlides - 1 ? _goNext : () => Navigator.pop(context),
                    icon: Icon(_currentSlide < _totalSlides - 1 ? Icons.arrow_forward_rounded : Icons.check_rounded, size: 18),
                    label: Text(_currentSlide < _totalSlides - 1 ? 'Lanjut' : 'Selesai'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: Colors.black,
                      shape: const StadiumBorder(),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCardShell({
    required String badge,
    required Color accent,
    required Widget child,
  }) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1926),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: accent.withValues(alpha: 0.35), width: 1.2),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            accent.withValues(alpha: 0.16),
            const Color(0xFF15141F),
            const Color(0xFF111018),
          ],
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: 0.18),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Text(
              badge,
              style: TextStyle(color: accent, fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 1.0),
            ),
          ),
          const SizedBox(height: 16),
          Expanded(child: SingleChildScrollView(child: child)),
        ],
      ),
    );
  }
}
