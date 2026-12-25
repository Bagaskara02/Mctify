import 'dart:async';
import 'dart:math' as math;
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/audio_quality.dart';
import '../models/lyric_line.dart';
import '../models/track.dart';
import '../services/audio_player_manager.dart';
import '../services/lyrics_service.dart';
import '../utils/artwork_palette.dart';
import '../widgets/audio_quality_modal.dart';
import '../widgets/optimized_image.dart';
import 'queue_view.dart';

class LyricsView extends StatefulWidget {
  final Track track;
  final AudioPlayerManager player;

  const LyricsView({
    super.key,
    required this.track,
    required this.player,
  });

  /// Opens the Lyrics view with a smooth vertical slide-up transition.
  static Future<T?> open<T>(
    BuildContext context, {
    required Track track,
    required AudioPlayerManager player,
  }) {
    return Navigator.push<T>(
      context,
      PageRouteBuilder<T>(
        pageBuilder: (context, animation, secondaryAnimation) => LyricsView(
          track: track,
          player: player,
        ),
        transitionsBuilder: (context, animation, secondaryAnimation, child) {
          const begin = Offset(0.0, 1.0);
          const end = Offset.zero;
          final curve = CurvedAnimation(
            parent: animation,
            curve: Curves.easeOutCubic,
            reverseCurve: Curves.easeInCubic,
          );
          return SlideTransition(
            position: Tween<Offset>(begin: begin, end: end).animate(curve),
            child: child,
          );
        },
        transitionDuration: const Duration(milliseconds: 340),
        reverseTransitionDuration: const Duration(milliseconds: 280),
      ),
    );
  }

  @override
  State<LyricsView> createState() => _LyricsViewState();
}

class _LyricsViewState extends State<LyricsView> with TickerProviderStateMixin {
  final LyricsService _lyricsService = LyricsService();
  final ScrollController _scrollController = ScrollController();

  late Track _currentTrack;
  List<LyricLine> _lyrics = [];
  bool _isLoading = true;
  bool _isSynced = true;
  int _activeLineIndex = 0;
  bool _userScrolled = false;
  Timer? _userScrollTimer;
  double _syncOffsetSec = 0.0;
  ArtworkColors _palette = ArtworkColors.fallbackDefault;
  String? _lastPaletteUrl;

  final Map<int, GlobalKey> _lineKeys = {};

  // 60 FPS sub-second interpolation ticker for smooth karaoke sweep
  late final Ticker _ticker;
  // Living ambient orb animation controller
  late final AnimationController _orbController;

  double _lastKnownPlayerSec = 0.0;
  int _lastKnownTimestampMs = 0;
  double _currentEffectiveSec = 0.0;
  double? _dragSeconds;

  @override
  void initState() {
    super.initState();
    _currentTrack = widget.player.currentTrack ?? widget.track;
    widget.player.addListener(_onPlayerStateChanged);
    _syncPalette(_currentTrack.artwork, _currentTrack.title);
    _loadLyrics();

    _lastKnownPlayerSec = widget.player.position.inMilliseconds / 1000.0;
    _lastKnownTimestampMs = DateTime.now().millisecondsSinceEpoch;
    _currentEffectiveSec = _lastKnownPlayerSec;

    _orbController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 18),
    )..repeat();

    _ticker = createTicker(_onTick);
    _ticker.start();
    _loadSavedSyncOffset();
  }

  Future<void> _loadSavedSyncOffset() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final key =
          'lyrics_sync_${_currentTrack.title.toLowerCase().trim()}_${_currentTrack.artist.toLowerCase().trim()}';
      final saved = prefs.getDouble(key);
      if (saved != null && mounted) {
        setState(() => _syncOffsetSec = saved);
      }
    } catch (_) {}
  }

  Future<void> _saveSyncOffset(double offset) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final key =
          'lyrics_sync_${_currentTrack.title.toLowerCase().trim()}_${_currentTrack.artist.toLowerCase().trim()}';
      await prefs.setDouble(key, offset);
    } catch (_) {}
  }

  void _syncPalette(String url, String title) {
    if (url == _lastPaletteUrl) return;
    _lastPaletteUrl = url;
    _palette = ArtworkPalette.getCachedOrFallback(url, seed: title);
    ArtworkPalette.extract(url, seed: title).then((pal) {
      if (mounted && _lastPaletteUrl == url) {
        setState(() => _palette = pal);
      }
    });
  }

  void _onPlayerStateChanged() {
    final active = widget.player.currentTrack;
    if (active != null &&
        (active.id != _currentTrack.id || active.title != _currentTrack.title)) {
      if (!mounted) return;
      _syncPalette(active.artwork, active.title);
      setState(() {
        _currentTrack = active;
        _isLoading = true;
        _lyrics = [];
        _activeLineIndex = 0;
        _userScrolled = false;
        _lastKnownPlayerSec = 0.0;
        _currentEffectiveSec = 0.0;
        _lastKnownTimestampMs = DateTime.now().millisecondsSinceEpoch;
        _lineKeys.clear();
      });
      _loadLyrics();
      _loadSavedSyncOffset();
      if (_scrollController.hasClients) {
        _scrollController.jumpTo(0.0);
      }
    }
  }

  void _onTick(Duration elapsed) {
    if (!mounted) return;

    final now = DateTime.now().millisecondsSinceEpoch;
    final playerSec = widget.player.position.inMilliseconds / 1000.0;

    final diff = (playerSec - _lastKnownPlayerSec).abs();
    if (diff > 0.75 || !widget.player.isPlaying) {
      _lastKnownPlayerSec = playerSec;
      _lastKnownTimestampMs = now;
      if ((playerSec - _currentEffectiveSec).abs() > 0.01) {
        setState(() => _currentEffectiveSec = playerSec);
      }
      return;
    }

    if (playerSec > _lastKnownPlayerSec) {
      _lastKnownPlayerSec = playerSec;
      _lastKnownTimestampMs = now;
    }

    if (widget.player.isPlaying) {
      final dt = (now - _lastKnownTimestampMs) / 1000.0;
      if (dt >= 0.0 && dt <= 4.0) {
        final interpolated = _lastKnownPlayerSec + dt;
        if (interpolated > _currentEffectiveSec) {
          setState(() => _currentEffectiveSec = interpolated);
        }
      }
    }
  }

  @override
  void dispose() {
    widget.player.removeListener(_onPlayerStateChanged);
    _ticker.dispose();
    _orbController.dispose();
    _userScrollTimer?.cancel();
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _loadLyrics() async {
    final target = _currentTrack;
    final result = await _lyricsService.fetchLyricsResult(
      target.artist,
      target.title,
      target.duration,
    );
    if (mounted && _currentTrack.id == target.id) {
      setState(() {
        _lyrics = result.lines;
        _isSynced = result.isSynced;
        _isLoading = false;
        _lineKeys.clear();
      });
    }
  }

  void _scrollToActive(int index) {
    if (!_scrollController.hasClients || index < 0 || _userScrolled) return;
    final key = _lineKeys[index];
    final lineCtx = key?.currentContext;
    if (lineCtx != null) {
      Scrollable.ensureVisible(
        lineCtx,
        alignment: 0.36,
        duration: const Duration(milliseconds: 420),
        curve: Curves.easeOutCubic,
      );
    } else {
      final viewport = _scrollController.position.viewportDimension;
      const avgItemHeight = 68.0;
      final target = (56.0 + (index * avgItemHeight)) - (viewport * 0.36);
      _scrollController.animateTo(
        target.clamp(0.0, _scrollController.position.maxScrollExtent),
        duration: const Duration(milliseconds: 420),
        curve: Curves.easeOutCubic,
      );
    }
  }

  void _returnToActiveLine() {
    HapticFeedback.selectionClick();
    _userScrollTimer?.cancel();
    setState(() => _userScrolled = false);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _scrollToActive(_activeLineIndex);
    });
  }

  void _copyLyricsSnippet() {
    if (_lyrics.isEmpty) return;
    final clip = _lyrics.take(8).map((l) => l.text).join('\n');
    Clipboard.setData(ClipboardData(
        text: '${_currentTrack.title} - ${_currentTrack.artist}\n\n$clip\n\n— McTify'));
    HapticFeedback.lightImpact();
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Cuplikan lirik disalin ke clipboard!'),
        duration: Duration(milliseconds: 1200),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  String _formatDuration(int totalSeconds) {
    final safe = totalSeconds.clamp(0, 35999);
    final mins = safe ~/ 60;
    final secs = safe % 60;
    return '$mins:${secs < 10 ? '0' : ''}$secs';
  }

  Widget _buildAmbientOrbsBackdrop(Size size) {
    return AnimatedBuilder(
      animation: _orbController,
      builder: (context, _) {
        final t = _orbController.value * math.pi * 2;
        final orbSize = math.max(size.width, size.height) * 0.72;

        return Stack(
          fit: StackFit.expand,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 600),
              curve: Curves.easeOutCubic,
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    _palette.primary,
                    _palette.secondary.withValues(alpha: 0.75),
                    const Color(0xFF07090F),
                  ],
                  stops: const [0.0, 0.52, 1.0],
                ),
              ),
            ),
            // Orb 1: Primary artwork glow drifting slowly
            Positioned(
              left: -orbSize * 0.25 + math.sin(t) * 65,
              top: -orbSize * 0.2 + math.cos(t * 0.8) * 50,
              width: orbSize,
              height: orbSize,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      _palette.primary.withValues(alpha: 0.65),
                      _palette.primary.withValues(alpha: 0.0),
                    ],
                  ),
                ),
              ),
            ),
            // Orb 2: Secondary artwork glow counter-drifting
            Positioned(
              right: -orbSize * 0.28 + math.cos(t * 0.9) * 70,
              top: size.height * 0.12 + math.sin(t * 1.1) * 55,
              width: orbSize * 0.95,
              height: orbSize * 0.95,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      _palette.secondary.withValues(alpha: 0.58),
                      _palette.secondary.withValues(alpha: 0.0),
                    ],
                  ),
                ),
              ),
            ),
            // Orb 3: Soft electric blue/indigo depth accent
            Positioned(
              left: size.width * 0.15 + math.sin(t * 0.7 + 1.4) * 60,
              bottom: -orbSize * 0.35 + math.cos(t) * 45,
              width: orbSize * 1.05,
              height: orbSize * 1.05,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      const Color(0xFF3B82F6).withValues(alpha: 0.32),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
            // Subtle atmospheric dark veil for crisp lyric contrast
            Container(
              color: Colors.black.withValues(alpha: 0.46),
            ),
          ],
        );
      },
    );
  }

  Widget _buildSyncCalibratorPill() {
    if (_lyrics.isEmpty) return const SizedBox.shrink();
    if (!_isSynced) {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: 0.28),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
        ),
        child: const Text(
          'Lirik Statis',
          style: TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w700),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.28),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          GestureDetector(
            onTap: () {
              HapticFeedback.selectionClick();
              final next = ((_syncOffsetSec - 0.1) * 10).round() / 10;
              setState(() => _syncOffsetSec = next);
              _saveSyncOffset(next);
            },
            child: const Padding(
              padding: EdgeInsets.symmetric(horizontal: 9, vertical: 3),
              child: Text('-0.1s',
                  style: TextStyle(color: Colors.white70, fontSize: 11.5, fontWeight: FontWeight.w700)),
            ),
          ),
          GestureDetector(
            onTap: () {
              HapticFeedback.selectionClick();
              setState(() => _syncOffsetSec = 0.0);
              _saveSyncOffset(0.0);
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              child: Text(
                'Sync ${_syncOffsetSec >= 0 ? '+' : ''}${_syncOffsetSec.toStringAsFixed(1)}s',
                style: TextStyle(
                  color: _syncOffsetSec != 0 ? const Color(0xFF60A5FA) : Colors.white,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
          GestureDetector(
            onTap: () {
              HapticFeedback.selectionClick();
              final next = ((_syncOffsetSec + 0.1) * 10).round() / 10;
              setState(() => _syncOffsetSec = next);
              _saveSyncOffset(next);
            },
            child: const Padding(
              padding: EdgeInsets.symmetric(horizontal: 9, vertical: 3),
              child: Text('+0.1s',
                  style: TextStyle(color: Colors.white70, fontSize: 11.5, fontWeight: FontWeight.w700)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLyricsStream({
    required double effectiveSec,
    required bool isTabletSplit,
  }) {
    final activeFontSize = isTabletSplit ? 34.0 : 27.0;
    final inactiveFontSize = isTabletSplit ? 24.0 : 21.0;

    if (_isLoading) {
      return const Center(
        child: CircularProgressIndicator(color: Color(0xFF60A5FA)),
      );
    }

    if (_lyrics.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: const [
              Icon(Icons.lyrics_outlined, color: Colors.white30, size: 52),
              SizedBox(height: 12),
              Text(
                'Lirik belum tersedia untuk lagu ini',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white60, fontSize: 15, fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
      );
    }

    return Stack(
      children: [
        ShaderMask(
          shaderCallback: (Rect bounds) {
            return const LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                Colors.transparent,
                Colors.white,
                Colors.white,
                Colors.transparent,
              ],
              stops: [0.0, 0.10, 0.86, 1.0],
            ).createShader(bounds);
          },
          blendMode: BlendMode.dstIn,
          child: NotificationListener<ScrollNotification>(
            onNotification: (notification) {
              if (notification is UserScrollNotification) {
                if (!_userScrolled) setState(() => _userScrolled = true);
                _userScrollTimer?.cancel();
                _userScrollTimer = Timer(const Duration(milliseconds: 3400), () {
                  if (mounted) {
                    setState(() => _userScrolled = false);
                  }
                });
              }
              return false;
            },
            child: ListView.builder(
              controller: _scrollController,
              physics: const BouncingScrollPhysics(),
              cacheExtent: 700,
              padding: EdgeInsets.symmetric(
                horizontal: isTabletSplit ? 32 : 24,
                vertical: isTabletSplit ? 84 : 64,
              ),
              itemCount: _lyrics.length,
              itemBuilder: (context, index) {
                final line = _lyrics[index];
                final isActive = index == _activeLineIndex;
                final isPassed = index < _activeLineIndex;
                final itemKey = _lineKeys.putIfAbsent(index, () => GlobalKey());

                if (line.isInstrumental || line.isInterlude) {
                  return KeyedSubtree(
                    key: itemKey,
                    child: InterludeDots(
                      line: line,
                      currentTimeSec: effectiveSec,
                      isActive: isActive,
                    ),
                  );
                }

                // Progressive depth-of-field blur (clears immediately when manually scrolling)
                final int distance =
                    (_isSynced && !_userScrolled) ? (index - _activeLineIndex).abs() : 0;
                final double blurSigma = !_isSynced || _userScrolled || distance == 0
                    ? 0.0
                    : distance == 1
                        ? 0.85
                        : 1.8;

                final Widget textChild = AnimatedDefaultTextStyle(
                  duration: const Duration(milliseconds: 320),
                  curve: Curves.easeOutCubic,
                  style: TextStyle(
                    fontSize: isActive ? activeFontSize : inactiveFontSize,
                    fontWeight: isActive ? FontWeight.w900 : FontWeight.w700,
                    height: 1.32,
                    letterSpacing: -0.45,
                  ),
                  child: isActive && line.words.isNotEmpty
                      ? Wrap(
                          spacing: isTabletSplit ? 9.0 : 7.0,
                          runSpacing: isTabletSplit ? 8.0 : 6.0,
                          children: line.words.map((w) {
                            return KaraokeWordWipe(
                              word: w,
                              fontSize: activeFontSize,
                              currentTimeSec: effectiveSec,
                              onTap: () {
                                widget.player.seek(
                                  Duration(milliseconds: (w.startTime * 1000).toInt()),
                                );
                                _userScrollTimer?.cancel();
                                setState(() => _userScrolled = false);
                                HapticFeedback.selectionClick();
                              },
                            );
                          }).toList(),
                        )
                      : Text(
                          line.text,
                          style: TextStyle(
                            color: !_isSynced
                                ? Colors.white.withValues(alpha: 0.90)
                                : isActive
                                    ? Colors.white
                                    : _userScrolled
                                        ? Colors.white.withValues(alpha: 0.72)
                                        : isPassed
                                            ? Colors.white.withValues(alpha: 0.30)
                                            : distance == 1
                                                ? Colors.white.withValues(alpha: 0.56)
                                                : Colors.white.withValues(alpha: 0.28),
                            shadows: isActive
                                ? const [
                                    Shadow(
                                      color: Color(0x993B82F6),
                                      blurRadius: 20,
                                    ),
                                  ]
                                : null,
                          ),
                        ),
                );

                return Padding(
                  key: itemKey,
                  padding: EdgeInsets.symmetric(vertical: isTabletSplit ? 16 : 13),
                  child: GestureDetector(
                    onTap: () {
                      if (_isSynced) {
                        widget.player.seek(Duration(milliseconds: (line.time * 1000).toInt()));
                        _userScrollTimer?.cancel();
                        setState(() => _userScrolled = false);
                        HapticFeedback.selectionClick();
                      }
                    },
                    child: AnimatedScale(
                      scale: isActive ? 1.0 : 0.94,
                      alignment: Alignment.centerLeft,
                      duration: const Duration(milliseconds: 380),
                      curve: Curves.easeOutCubic,
                      child: blurSigma > 0.05
                          ? ImageFiltered(
                              imageFilter: ImageFilter.blur(
                                sigmaX: blurSigma,
                                sigmaY: blurSigma,
                              ),
                              child: textChild,
                            )
                          : textChild,
                    ),
                  ),
                );
              },
            ),
          ),
        ),

        // Floating UX pill: Return to active sung line after manual scroll
        if (_userScrolled && _isSynced && _lyrics.isNotEmpty)
          Positioned(
            right: isTabletSplit ? 28 : 16,
            bottom: isTabletSplit ? 22 : 12,
            child: GestureDetector(
              onTap: _returnToActiveLine,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.55),
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.26)),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.45),
                      blurRadius: 16,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.vertical_align_center_rounded,
                        color: Color(0xFF60A5FA), size: 16),
                    SizedBox(width: 7),
                    Text(
                      'Kembali ke baris aktif',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildScrubberAndTransport({
    required int posSec,
    required int durSec,
    required bool compact,
  }) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        SliderTheme(
          data: SliderTheme.of(context).copyWith(
            trackHeight: 3.5,
            activeTrackColor: Colors.white,
            inactiveTrackColor: Colors.white24,
            thumbColor: Colors.white,
            thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 5.5),
            overlayShape: SliderComponentShape.noOverlay,
          ),
          child: Slider(
            value: (_dragSeconds ?? posSec.toDouble()).clamp(0.0, durSec.toDouble()),
            max: durSec.toDouble(),
            onChanged: (val) => setState(() => _dragSeconds = val),
            onChangeEnd: (val) {
              widget.player.seek(Duration(seconds: val.round()));
              setState(() => _dragSeconds = null);
            },
          ),
        ),
        const SizedBox(height: 4),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              _formatDuration(posSec),
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.72),
                fontSize: 11,
                fontWeight: FontWeight.w600,
              ),
            ),
            Text(
              '-${_formatDuration(durSec - posSec)}',
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.72),
                fontSize: 11,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
        SizedBox(height: compact ? 2 : 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            IconButton(
              icon: const Icon(Icons.skip_previous_rounded, color: Colors.white, size: 34),
              onPressed: () {
                HapticFeedback.lightImpact();
                widget.player.previous();
              },
            ),
            SizedBox(width: compact ? 16 : 20),
            GestureDetector(
              onTap: () {
                HapticFeedback.mediumImpact();
                widget.player.togglePlayPause();
              },
              child: Container(
                width: compact ? 52 : 58,
                height: compact ? 52 : 58,
                decoration: BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.35),
                      blurRadius: 16,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: Icon(
                  widget.player.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                  color: Colors.black,
                  size: compact ? 32 : 36,
                ),
              ),
            ),
            SizedBox(width: compact ? 16 : 20),
            IconButton(
              icon: const Icon(Icons.skip_next_rounded, color: Colors.white, size: 34),
              onPressed: () {
                HapticFeedback.lightImpact();
                widget.player.next();
              },
            ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    const double anticipatoryLeadSec = 0.10;
    final effectiveSec = math.max(0.0, _currentEffectiveSec + anticipatoryLeadSec + _syncOffsetSec);

    int currentActive = -1;
    if (_isSynced) {
      for (int i = 0; i < _lyrics.length; i++) {
        if (_lyrics[i].time <= effectiveSec) {
          if (i == _lyrics.length - 1 || _lyrics[i + 1].time > effectiveSec) {
            currentActive = i;
            break;
          }
        }
      }
    }

    if (currentActive != -1 && currentActive != _activeLineIndex) {
      _activeLineIndex = currentActive;
      if (!_userScrolled) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _scrollToActive(_activeLineIndex);
        });
      }
    }

    final size = MediaQuery.sizeOf(context);
    final isTabletSplit = size.width >= 700;
    final durSec = widget.player.duration.inSeconds > 0
        ? widget.player.duration.inSeconds
        : (_currentTrack.duration > 0 ? _currentTrack.duration : 1);
    final posSec = widget.player.position.inSeconds.clamp(0, durSec);

    return Scaffold(
      backgroundColor: const Color(0xFF07090F),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // 1. Living multi-orb artwork ambient backdrop
          _buildAmbientOrbsBackdrop(size),

          // 2. Adaptive foreground UI
          SafeArea(
            child: isTabletSplit
                ? Row(
                    children: [
                      // Left Stage (scroll-safe even on 1024x600 horizontal tablets!)
                      Expanded(
                        flex: 4,
                        child: LayoutBuilder(
                          builder: (context, constraints) {
                            final artSize = math.min(
                              276.0,
                              math.min(constraints.maxWidth * 0.70, size.height * 0.36),
                            );
                            return SingleChildScrollView(
                              physics: const BouncingScrollPhysics(),
                              padding: const EdgeInsets.fromLTRB(20, 10, 16, 16),
                              child: ConstrainedBox(
                                constraints: BoxConstraints(
                                  minHeight: math.max(0.0, constraints.maxHeight - 26),
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    // Top Utility Row: Close, Quality, Queue, Share
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        IconButton(
                                          icon: const Icon(Icons.keyboard_arrow_down_rounded,
                                              size: 32, color: Colors.white),
                                          tooltip: 'Tutup Lirik',
                                          onPressed: () => Navigator.pop(context),
                                        ),
                                        Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            GestureDetector(
                                              onTap: () =>
                                                  AudioQualityModal.show(context, widget.player),
                                              child: Container(
                                                padding: const EdgeInsets.symmetric(
                                                    horizontal: 9, vertical: 4),
                                                decoration: BoxDecoration(
                                                  gradient: widget.player.audioQuality ==
                                                          AudioQuality.lossless
                                                      ? const LinearGradient(colors: [
                                                          Color(0xFFF59E0B),
                                                          Color(0xFFFBBF24)
                                                        ])
                                                      : null,
                                                  color: widget.player.audioQuality ==
                                                          AudioQuality.lossless
                                                      ? null
                                                      : Colors.white.withValues(alpha: 0.12),
                                                  borderRadius: BorderRadius.circular(14),
                                                ),
                                                child: Text(
                                                  widget.player.audioQuality ==
                                                          AudioQuality.lossless
                                                      ? 'LOSSLESS'
                                                      : widget.player.audioQuality.bitrate,
                                                  style: TextStyle(
                                                    color: widget.player.audioQuality ==
                                                            AudioQuality.lossless
                                                        ? Colors.black
                                                        : Colors.white,
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.w900,
                                                  ),
                                                ),
                                              ),
                                            ),
                                            IconButton(
                                              icon: const Icon(Icons.queue_music_rounded,
                                                  color: Colors.white70, size: 22),
                                              tooltip: 'Antrean Lagu',
                                              onPressed: () =>
                                                  QueueView.show(context, widget.player),
                                            ),
                                            IconButton(
                                              icon: const Icon(Icons.share_outlined,
                                                  color: Colors.white70, size: 20),
                                              tooltip: 'Salin Lirik',
                                              onPressed: _copyLyricsSnippet,
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),

                                    const SizedBox(height: 12),

                                    // Floating Glowing Artwork
                                    AnimatedScale(
                                      scale: widget.player.isPlaying ? 1.0 : 0.93,
                                      duration: const Duration(milliseconds: 420),
                                      curve: Curves.easeOutBack,
                                      child: Container(
                                        width: artSize,
                                        height: artSize,
                                        decoration: BoxDecoration(
                                          borderRadius: BorderRadius.circular(20),
                                          boxShadow: [
                                            BoxShadow(
                                              color: _palette.primary.withValues(alpha: 0.55),
                                              blurRadius: 36,
                                              spreadRadius: 2,
                                              offset: const Offset(0, 14),
                                            ),
                                            BoxShadow(
                                              color: Colors.black.withValues(alpha: 0.45),
                                              blurRadius: 20,
                                              offset: const Offset(0, 8),
                                            ),
                                          ],
                                        ),
                                        child: ClipRRect(
                                          borderRadius: BorderRadius.circular(20),
                                          child: OptimizedImage(
                                            imageUrl: _currentTrack.artwork,
                                            width: artSize,
                                            height: artSize,
                                            borderRadius: BorderRadius.circular(20),
                                            memCacheWidth: 600,
                                            memCacheHeight: 600,
                                          ),
                                        ),
                                      ),
                                    ),

                                    const SizedBox(height: 18),

                                    // Track Title & Artist
                                    Padding(
                                      padding: const EdgeInsets.symmetric(horizontal: 8),
                                      child: Column(
                                        children: [
                                          Text(
                                            _currentTrack.title,
                                            textAlign: TextAlign.center,
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              color: Colors.white,
                                              fontSize: 22,
                                              fontWeight: FontWeight.w900,
                                              letterSpacing: -0.4,
                                              height: 1.15,
                                            ),
                                          ),
                                          const SizedBox(height: 4),
                                          Text(
                                            _currentTrack.artist,
                                            textAlign: TextAlign.center,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                              color: Colors.white.withValues(alpha: 0.72),
                                              fontSize: 14.5,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),

                                    const SizedBox(height: 16),

                                    // Scrubber + Transport
                                    Padding(
                                      padding: const EdgeInsets.symmetric(horizontal: 8),
                                      child: _buildScrubberAndTransport(
                                        posSec: posSec,
                                        durSec: durSec,
                                        compact: size.height < 680,
                                      ),
                                    ),

                                    const SizedBox(height: 12),

                                    // Sync Calibrator Pill
                                    _buildSyncCalibratorPill(),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      ),

                      // Subtle hairline divider between stages
                      Container(
                        width: 1,
                        margin: const EdgeInsets.symmetric(vertical: 28),
                        color: Colors.white.withValues(alpha: 0.08),
                      ),

                      // Right Stage: Full-height Feathered Cinematic Karaoke Lyrics
                      Expanded(
                        flex: 6,
                        child: _buildLyricsStream(
                          effectiveSec: effectiveSec,
                          isTabletSplit: true,
                        ),
                      ),
                    ],
                  )
                : Column(
                    children: [
                      // Compact Phone Header
                      GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onVerticalDragUpdate: (details) {
                          if ((details.primaryDelta ?? 0) > 10) {
                            HapticFeedback.lightImpact();
                            Navigator.pop(context);
                          }
                        },
                        onVerticalDragEnd: (details) {
                          if ((details.primaryVelocity ?? 0) > 180) {
                            HapticFeedback.lightImpact();
                            Navigator.pop(context);
                          }
                        },
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(10, 8, 12, 4),
                          child: Row(
                            children: [
                              IconButton(
                                icon: const Icon(Icons.keyboard_arrow_down_rounded,
                                    size: 32, color: Colors.white),
                                onPressed: () => Navigator.pop(context),
                              ),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(6),
                                child: OptimizedImage(
                                  imageUrl: _currentTrack.artwork,
                                  width: 36,
                                  height: 36,
                                  memCacheWidth: 80,
                                  memCacheHeight: 80,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Flexible(
                                          child: Text(
                                            _currentTrack.title,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              color: Colors.white,
                                              fontSize: 14.5,
                                              fontWeight: FontWeight.w800,
                                            ),
                                          ),
                                        ),
                                        if (widget.player.audioQuality == AudioQuality.lossless) ...[
                                          const SizedBox(width: 6),
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 5, vertical: 1.5),
                                            decoration: BoxDecoration(
                                              gradient: const LinearGradient(colors: [
                                                Color(0xFFF59E0B),
                                                Color(0xFFFBBF24)
                                              ]),
                                              borderRadius: BorderRadius.circular(4),
                                            ),
                                            child: const Text(
                                              'LOSSLESS',
                                              style: TextStyle(
                                                  color: Colors.black,
                                                  fontSize: 8,
                                                  fontWeight: FontWeight.w900),
                                            ),
                                          ),
                                        ],
                                      ],
                                    ),
                                    Text(
                                      _currentTrack.artist,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        color: Colors.white.withValues(alpha: 0.72),
                                        fontSize: 12,
                                        fontWeight: FontWeight.w500,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              IconButton(
                                icon: Icon(
                                  Icons.high_quality_rounded,
                                  color: widget.player.audioQuality == AudioQuality.lossless
                                      ? const Color(0xFFFBBF24)
                                      : Colors.white70,
                                  size: 22,
                                ),
                                tooltip: 'Kualitas Audio',
                                onPressed: () => AudioQualityModal.show(context, widget.player),
                              ),
                              IconButton(
                                icon: const Icon(Icons.share_outlined,
                                    color: Colors.white70, size: 20),
                                tooltip: 'Salin Lirik',
                                onPressed: _copyLyricsSnippet,
                              ),
                            ],
                          ),
                        ),
                      ),

                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: _buildSyncCalibratorPill(),
                      ),

                      // Feathered Phone Lyrics Stream
                      Expanded(
                        child: _buildLyricsStream(
                          effectiveSec: effectiveSec,
                          isTabletSplit: false,
                        ),
                      ),

                      // Frosted Bottom Controls Bar
                      Container(
                        padding: const EdgeInsets.fromLTRB(18, 8, 18, 12),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.42),
                          border: Border(
                            top: BorderSide(color: Colors.white.withValues(alpha: 0.10)),
                          ),
                        ),
                        child: _buildScrubberAndTransport(
                          posSec: posSec,
                          durSec: durSec,
                          compact: true,
                        ),
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

/// Fluid sinusoidal 3-orb breathing wave for instrumental interludes
class InterludeDots extends StatelessWidget {
  final LyricLine line;
  final double currentTimeSec;
  final bool isActive;

  const InterludeDots({
    super.key,
    required this.line,
    required this.currentTimeSec,
    required this.isActive,
  });

  @override
  Widget build(BuildContext context) {
    final dur = math.max(0.5, line.endTime - line.time);
    final progress = ((currentTimeSec - line.time) / dur).clamp(0.0, 1.0);

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 22),
      child: Row(
        children: List.generate(3, (i) {
          final phase = progress * math.pi * 4 - i * 0.9;
          final wave = isActive ? (math.sin(phase) * 0.5 + 0.5) : 0.0;
          final dotSize = isActive ? (8.0 + wave * 5.0) : 7.5;
          final opacity = isActive ? (0.35 + wave * 0.65) : 0.22;

          return Padding(
            padding: const EdgeInsets.only(right: 11),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 140),
              width: dotSize,
              height: dotSize,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: opacity),
                shape: BoxShape.circle,
                boxShadow: isActive && wave > 0.55
                    ? [
                        BoxShadow(
                          color: const Color(0xFF60A5FA).withValues(alpha: 0.8),
                          blurRadius: 12,
                          spreadRadius: 1,
                        ),
                      ]
                    : null,
              ),
            ),
          );
        }),
      ),
    );
  }
}

/// Syllable / Word Karaoke Buoyant Glow Fade-Wipe Widget
class KaraokeWordWipe extends StatelessWidget {
  final LyricWord word;
  final double currentTimeSec;
  final double fontSize;
  final VoidCallback onTap;

  const KaraokeWordWipe({
    super.key,
    required this.word,
    required this.currentTimeSec,
    this.fontSize = 28.0,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final start = word.startTime;
    final end = word.endTime;

    double progress;
    if (currentTimeSec < start) {
      progress = 0.0;
    } else if (currentTimeSec >= end) {
      progress = 1.0;
    } else {
      progress = (currentTimeSec - start) / (word.duration > 0.01 ? word.duration : 0.01);
      progress = progress.clamp(0.0, 1.0);
    }

    final isActivelySinging = progress > 0.0 && progress < 1.0;

    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 120),
        transform: Matrix4.translationValues(0, isActivelySinging ? -2.5 : 0, 0),
        child: isActivelySinging
            ? ShaderMask(
                shaderCallback: (Rect bounds) {
                  final p = progress.clamp(0.0, 1.0);
                  final stopA = (p - 0.06).clamp(0.0, 1.0);
                  final stopB = (p + 0.06).clamp(0.0, 1.0);

                  return LinearGradient(
                    begin: Alignment.centerLeft,
                    end: Alignment.centerRight,
                    colors: const [
                      Color(0xFFFFFFFF),
                      Color(0xFF60A5FA),
                      Color(0x40FFFFFF),
                      Color(0x40FFFFFF),
                    ],
                    stops: [0.0, stopA, stopB, 1.0],
                  ).createShader(bounds);
                },
                blendMode: BlendMode.srcIn,
                child: Text(
                  word.word,
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: fontSize,
                    fontWeight: FontWeight.w900,
                    height: 1.32,
                    letterSpacing: -0.45,
                    shadows: const [
                      Shadow(
                        color: Color(0xCC3B82F6),
                        blurRadius: 18,
                      ),
                    ],
                  ),
                ),
              )
            : Text(
                word.word,
                style: TextStyle(
                  color: progress >= 1.0 ? Colors.white : Colors.white.withAlpha(72),
                  fontSize: fontSize,
                  fontWeight: progress >= 1.0 ? FontWeight.w800 : FontWeight.w600,
                  height: 1.32,
                  letterSpacing: -0.45,
                  shadows: progress >= 1.0
                      ? const [
                          Shadow(
                            color: Color(0x553B82F6),
                            blurRadius: 10,
                          ),
                        ]
                      : null,
                ),
              ),
      ),
    );
  }
}
