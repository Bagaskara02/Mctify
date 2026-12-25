import 'dart:async';
import 'dart:io';
import 'dart:ui';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'services/audio_player_manager.dart';
import 'services/audio_proxy_server.dart';
import 'services/equalizer_service.dart';
import 'services/media_audio_handler.dart';
import 'services/music_api_service.dart';
import 'services/storage_service.dart';
import 'theme/app_theme.dart';
import 'utils/artwork_palette.dart';
import 'utils/responsive_layout.dart';
import 'views/home_view.dart';
import 'views/library_view.dart';
import 'views/lyrics_view.dart';
import 'views/search_view.dart';
import 'views/import_playlist_view.dart';
import 'widgets/fullscreen_player.dart';
import 'widgets/mini_player.dart';
import 'widgets/floating_bubble_player.dart';
import 'widgets/optimized_image.dart';
import 'widgets/tactile_scale_tap.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Configure AudioSession for iOS background audio & silent switch override
  if (!kIsWeb && Platform.isIOS) {
    try {
      final session = await AudioSession.instance;
      await session.configure(const AudioSessionConfiguration.music());
    } catch (e) {
      debugPrint('AudioSession init note: $e');
    }
  }

  // Pre-warm local AudioProxyServer socket & YouTube visitorData so initial play starts cleanly in ~130ms
  if (!kIsWeb) {
    try {
      unawaited(AudioProxyServer.instance.ensureStarted());
      unawaited(MusicApiService.prewarmVisitorData());
    } catch (_) {}
  }

  MediaAudioHandler? mediaHandler;
  try {
    mediaHandler = await AudioService.init(
      builder: () => MediaAudioHandler(),
      config: const AudioServiceConfig(
        androidNotificationChannelId: 'com.mcmusic.app.channel.audio',
        androidNotificationChannelName: 'McTify Playback',
        androidNotificationOngoing: true,
        androidStopForegroundOnPause: true,
        androidNotificationIcon: 'mipmap/ic_launcher',
      ),
    );
  } catch (e) {
    debugPrint('AudioService init note: $e');
  }

  runApp(McTifyApp(mediaHandler: mediaHandler));
}

class McTifyApp extends StatelessWidget {
  final MediaAudioHandler? mediaHandler;

  const McTifyApp({super.key, this.mediaHandler});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'McTify',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.darkTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: ThemeMode.dark,
      home: MainNavigationScreen(mediaHandler: mediaHandler),
    );
  }
}

class MainNavigationScreen extends StatefulWidget {
  final MediaAudioHandler? mediaHandler;

  const MainNavigationScreen({super.key, this.mediaHandler});

  @override
  State<MainNavigationScreen> createState() => _MainNavigationScreenState();
}

class _MainNavigationScreenState extends State<MainNavigationScreen>
    with SingleTickerProviderStateMixin {
  late final AudioPlayerManager _player;
  final StorageService _storage = StorageService();

  int _currentIndex = 0;
  bool _isLiked = false;
  bool _isBubbleActive = false;
  bool? _userRailExpanded;
  String? _lastCheckedTrackId;

  late final AnimationController _tabAnimController;
  late final Animation<double> _tabFadeAnim;
  late final Animation<Offset> _tabSlideAnim;

  @override
  void initState() {
    super.initState();
    _player = AudioPlayerManager(mediaHandler: widget.mediaHandler);
    _player.addListener(_onPlayerStateChanged);
    _tabAnimController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 240),
      value: 1.0,
    );
    _tabFadeAnim = Tween<double>(begin: 0.86, end: 1.0).animate(
      CurvedAnimation(parent: _tabAnimController, curve: Curves.easeOutCubic),
    );
    _tabSlideAnim = Tween<Offset>(
      begin: const Offset(0, 0.015),
      end: Offset.zero,
    ).animate(
      CurvedAnimation(parent: _tabAnimController, curve: Curves.easeOutCubic),
    );
    // Cold start pre-warm: ensure persisted equalizer settings are restored immediately
    EqualizerService.instance;
    _checkBatteryOptimizations();
  }

  void _selectTab(int index) {
    if (_currentIndex == index) return;
    HapticFeedback.selectionClick();
    setState(() => _currentIndex = index);
    _tabAnimController.forward(from: 0.0);
  }

  Future<void> _checkBatteryOptimizations() async {
    try {
      const channel = MethodChannel('com.mcmusic.app/wakelock');
      final isIgnoring = await channel.invokeMethod<bool>('isIgnoringBatteryOptimizations');
      if (isIgnoring == false) {
        await channel.invokeMethod('requestIgnoreBatteryOptimizations');
      }
    } catch (_) {}
  }

  void _onPlayerStateChanged() async {
    final track = _player.currentTrack;
    if (track != null && track.id != _lastCheckedTrackId) {
      _lastCheckedTrackId = track.id;
      final liked = await _storage.isTrackLiked(track.id);
      if (mounted) {
        setState(() => _isLiked = liked);
      }
    }
  }

  void _toggleLike() async {
    final track = _player.currentTrack;
    if (track != null) {
      await _storage.toggleLikeTrack(track);
      if (mounted) {
        setState(() => _isLiked = !_isLiked);
      }
    }
  }

  @override
  void dispose() {
    _tabAnimController.dispose();
    _player.removeListener(_onPlayerStateChanged);
    _player.dispose();
    super.dispose();
  }

  Widget _buildTabletSideRail({
    required bool isExpanded,
    required VoidCallback onToggleExpand,
  }) {
    final navItems = [
      (Icons.home_outlined, Icons.home_filled, 'Beranda'),
      (Icons.search_rounded, Icons.search_rounded, 'Cari'),
      (Icons.library_music_outlined, Icons.library_music_rounded, 'Koleksi'),
      (Icons.swap_horizontal_circle_outlined, Icons.swap_horizontal_circle_rounded, 'Impor'),
    ];

    return ListenableBuilder(
      listenable: _player,
      builder: (context, _) {
        final activeTrack = _player.currentTrack;
        final railPalette = activeTrack != null
            ? ArtworkPalette.getCachedOrFallback(activeTrack.artwork, seed: activeTrack.title)
            : null;

        return AnimatedContainer(
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOutCubic,
          width: isExpanded ? 236 : 82,
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                railPalette != null
                    ? Color.alphaBlend(
                        railPalette.primary.withValues(alpha: 0.22),
                        const Color(0xFF0E1015),
                      )
                    : const Color(0xFF0E1015),
                const Color(0xFF0B0D12),
              ],
            ),
            border: Border(
              right: BorderSide(color: Colors.white.withValues(alpha: 0.08), width: 1),
            ),
          ),
          child: SafeArea(
            right: false,
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: isExpanded ? 12 : 10, vertical: 14),
              child: Column(
                crossAxisAlignment:
                    isExpanded ? CrossAxisAlignment.start : CrossAxisAlignment.center,
                children: [
                  // Brand + Expand/Collapse toggle
                  Row(
                    mainAxisAlignment:
                        isExpanded ? MainAxisAlignment.spaceBetween : MainAxisAlignment.center,
                    children: [
                      if (isExpanded)
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              width: 34,
                              height: 34,
                              decoration: const BoxDecoration(
                                color: AppTheme.primaryAzure,
                                shape: BoxShape.circle,
                              ),
                              child: const Center(
                                child: Text(
                                  'M',
                                  style: TextStyle(
                                    color: Colors.black,
                                    fontSize: 16,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            const Text(
                              'McTify',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 19,
                                fontWeight: FontWeight.w900,
                                letterSpacing: -0.4,
                              ),
                            ),
                          ],
                        ),
                      IconButton(
                        onPressed: () {
                          HapticFeedback.lightImpact();
                          onToggleExpand();
                        },
                        tooltip: isExpanded ? 'Ciutkan Sidebar' : 'Perluas Sidebar',
                        icon: Icon(
                          isExpanded ? Icons.menu_open_rounded : Icons.menu_rounded,
                          color: Colors.white70,
                          size: 22,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),

                  // Rail Navigation Items with glowing left active indicator bar
                  ...List.generate(navItems.length, (idx) {
                    final isSelected = _currentIndex == idx;
                    final (unselectedIcon, selectedIcon, label) = navItems[idx];

                    return Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: TactileScaleTap(
                        onTap: () => _selectTab(idx),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 240),
                          curve: Curves.easeOutCubic,
                          width: double.infinity,
                          height: 48,
                          padding: EdgeInsets.only(
                            left: isExpanded ? 10 : 0,
                            right: isExpanded ? 14 : 0,
                          ),
                          decoration: BoxDecoration(
                            color: isSelected
                                ? AppTheme.primaryAzure.withValues(alpha: 0.16)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: isSelected
                                  ? AppTheme.primaryAzure.withValues(alpha: 0.36)
                                  : Colors.transparent,
                            ),
                          ),
                          child: Row(
                            mainAxisAlignment:
                                isExpanded ? MainAxisAlignment.start : MainAxisAlignment.center,
                            children: [
                              if (isExpanded)
                                AnimatedContainer(
                                  duration: const Duration(milliseconds: 220),
                                  width: 3,
                                  height: isSelected ? 22 : 0,
                                  margin: const EdgeInsets.only(right: 10),
                                  decoration: BoxDecoration(
                                    color: AppTheme.primaryAzure,
                                    borderRadius: BorderRadius.circular(2),
                                    boxShadow: isSelected
                                        ? [
                                            BoxShadow(
                                              color: AppTheme.primaryAzure.withValues(alpha: 0.7),
                                              blurRadius: 8,
                                            ),
                                          ]
                                        : null,
                                  ),
                                ),
                              Icon(
                                isSelected ? selectedIcon : unselectedIcon,
                                color: isSelected ? AppTheme.primaryAzure : AppTheme.textMuted,
                                size: 23,
                              ),
                              if (isExpanded) ...[
                                const SizedBox(width: 13),
                                Expanded(
                                  child: Text(
                                    label,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      color: isSelected ? Colors.white : AppTheme.textMuted,
                                      fontSize: 14,
                                      fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    );
                  }),

                  const Spacer(),

                  // Pinned Live Now-Playing Card (eliminates dead space at bottom of tablet rail!)
                  if (activeTrack != null)
                    isExpanded
                        ? TactileScaleTap(
                            onTap: () {
                              HapticFeedback.lightImpact();
                              showModalBottomSheet(
                                context: context,
                                isScrollControlled: true,
                                backgroundColor: Colors.transparent,
                                builder: (_) => FullscreenPlayer(
                                  player: _player,
                                  isLiked: _isLiked,
                                  onToggleLike: _toggleLike,
                                ),
                              );
                            },
                            child: Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.06),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: Colors.white.withValues(alpha: 0.10)),
                              ),
                              child: Row(
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(8),
                                    child: OptimizedImage(
                                      imageUrl: activeTrack.artwork,
                                      width: 42,
                                      height: 42,
                                      memCacheWidth: 96,
                                      memCacheHeight: 96,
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
                                            Icon(
                                              _player.isPlaying
                                                  ? Icons.graphic_eq_rounded
                                                  : Icons.pause_rounded,
                                              size: 12,
                                              color: AppTheme.primaryAzure,
                                            ),
                                            const SizedBox(width: 4),
                                            Expanded(
                                              child: Text(
                                                activeTrack.title,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w800,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          activeTrack.artist,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: AppTheme.textMuted,
                                            fontSize: 10.5,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  IconButton(
                                    icon: const Icon(Icons.lyrics_outlined,
                                        color: Colors.white70, size: 19),
                                    tooltip: 'Buka Lirik Sinematik',
                                    padding: const EdgeInsets.all(4),
                                    constraints: const BoxConstraints(),
                                    onPressed: () {
                                      HapticFeedback.lightImpact();
                                      LyricsView.open(
                                        context,
                                        track: activeTrack,
                                        player: _player,
                                      );
                                    },
                                  ),
                                ],
                              ),
                            ),
                          )
                        : TactileScaleTap(
                            onTap: () {
                              HapticFeedback.lightImpact();
                              showModalBottomSheet(
                                context: context,
                                isScrollControlled: true,
                                backgroundColor: Colors.transparent,
                                builder: (_) => FullscreenPlayer(
                                  player: _player,
                                  isLiked: _isLiked,
                                  onToggleLike: _toggleLike,
                                ),
                              );
                            },
                            child: Container(
                              width: 46,
                              height: 46,
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: AppTheme.primaryAzure.withValues(alpha: 0.65),
                                  width: 1.5,
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: (railPalette?.primary ?? AppTheme.primaryAzure)
                                        .withValues(alpha: 0.45),
                                    blurRadius: 12,
                                  ),
                                ],
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: OptimizedImage(
                                imageUrl: activeTrack.artwork,
                                width: 46,
                                height: 46,
                                memCacheWidth: 96,
                                memCacheHeight: 96,
                              ),
                            ),
                          ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final isTablet = ResponsiveLayout.isTablet(context);
    final isWideTablet = ResponsiveLayout.isWideTablet(context);
    final isRailExpanded = _userRailExpanded ?? isWideTablet;

    final pages = [
      HomeView(player: _player),
      SearchView(player: _player),
      LibraryView(player: _player),
      ImportPlaylistView(
        player: _player,
        onPlaylistImported: () {
          _selectTab(2); // Auto-switch to Library (Koleksi) so imported playlist is visible immediately!
        },
      ),
    ];

    final mainStack = Stack(
      children: [
        // Smooth Fade + Micro-Slide Tab Container (preserves scroll/state in IndexedStack)
        FadeTransition(
          opacity: _tabFadeAnim,
          child: SlideTransition(
            position: _tabSlideAnim,
            child: IndexedStack(
              index: _currentIndex,
              children: pages,
            ),
          ),
        ),

        // Spotify-style Draggable Floating Bubble Player Overlay
        ListenableBuilder(
          listenable: _player,
          builder: (context, _) {
            if (!_isBubbleActive || _player.currentTrack == null) {
              return const SizedBox.shrink();
            }

            return FloatingBubblePlayer(
              player: _player,
              isLiked: _isLiked,
              onToggleLike: _toggleLike,
              onClose: () => setState(() => _isBubbleActive = false),
            );
          },
        ),

        // Sleek Docked Tablet MiniPlayer floating cleanly at the bottom center
        if (isTablet)
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: ListenableBuilder(
              listenable: _player,
              builder: (context, _) {
                if (_player.currentTrack == null) return const SizedBox.shrink();
                return Container(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.black.withValues(alpha: 0.0),
                        Colors.black.withValues(alpha: 0.78),
                      ],
                    ),
                  ),
                  child: SafeArea(
                    top: false,
                    child: Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 960),
                        child: Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: MiniPlayer(
                            player: _player,
                            isLiked: _isLiked,
                            onToggleLike: _toggleLike,
                            onToggleBubble: () {
                              setState(() => _isBubbleActive = !_isBubbleActive);
                            },
                            isBubbleActive: _isBubbleActive,
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
      ],
    );

    if (isTablet) {
      return Scaffold(
        backgroundColor: const Color(0xFF121212),
        body: Row(
          children: [
            _buildTabletSideRail(
              isExpanded: isRailExpanded,
              onToggleExpand: () =>
                  setState(() => _userRailExpanded = !isRailExpanded),
            ),
            Expanded(child: mainStack),
          ],
        ),
      );
    }

    return Scaffold(
      extendBody: true,
      body: mainStack,
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              Colors.black.withValues(alpha: 0.0),
              Colors.black.withValues(alpha: 0.85),
              Colors.black.withValues(alpha: 0.98),
              Colors.black,
            ],
            stops: const [0.0, 0.22, 0.6, 1.0],
          ),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Floating Mini Player (Seamlessly docked right above Bottom Navigation Bar)
              ListenableBuilder(
                listenable: _player,
                builder: (context, _) {
                  if (_player.currentTrack == null) return const SizedBox.shrink();

                  return MiniPlayer(
                    player: _player,
                    isLiked: _isLiked,
                    onToggleLike: _toggleLike,
                    onToggleBubble: () {
                      setState(() => _isBubbleActive = !_isBubbleActive);
                    },
                    isBubbleActive: _isBubbleActive,
                  );
                },
              ),
              if (!kIsWeb && Platform.isIOS)
                _buildIosLiquidGlassNavbar()
              else
                BottomNavigationBar(
                currentIndex: _currentIndex,
                onTap: _selectTab,
                type: BottomNavigationBarType.fixed,
                backgroundColor: Colors.transparent,
                elevation: 0,
                selectedItemColor: Colors.white,
                unselectedItemColor: AppTheme.textMuted,
                selectedLabelStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                unselectedLabelStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500),
                items: const [
                  BottomNavigationBarItem(
                    icon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.home_outlined, size: 24),
                    ),
                    activeIcon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.home_filled, color: AppTheme.primaryAzure, size: 25),
                    ),
                    label: 'Beranda',
                  ),
                  BottomNavigationBarItem(
                    icon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.search, size: 24),
                    ),
                    activeIcon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.search_rounded, color: AppTheme.primaryAzure, size: 25),
                    ),
                    label: 'Cari',
                  ),
                  BottomNavigationBarItem(
                    icon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.library_music_outlined, size: 24),
                    ),
                    activeIcon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.library_music_rounded, color: AppTheme.primaryAzure, size: 25),
                    ),
                    label: 'Koleksi',
                  ),
                  BottomNavigationBarItem(
                    icon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.swap_horizontal_circle_outlined, size: 24),
                    ),
                    activeIcon: Padding(
                      padding: EdgeInsets.only(bottom: 2),
                      child: Icon(Icons.swap_horizontal_circle_rounded, color: AppTheme.primaryAzure, size: 25),
                    ),
                    label: 'Impor',
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Liquid Glass floating dock navbar exclusively for iOS (ref: iOS Liquid Glass / BetaProfiles)
  /// Features optical frosted glass with specular highlight refraction and fluid sliding glass pill animation.
  Widget _buildIosLiquidGlassNavbar() {
    final navItems = [
      (Icons.home_outlined, Icons.home_filled, 'Beranda'),
      (Icons.search_rounded, Icons.search_rounded, 'Cari'),
      (Icons.library_music_outlined, Icons.library_music_rounded, 'Koleksi'),
      (Icons.swap_horizontal_circle_outlined, Icons.swap_horizontal_circle_rounded, 'Impor'),
    ];

    const double dockHeight = 56.0;
    const double pillHeight = 42.0;

    return Padding(
      padding: const EdgeInsets.only(left: 18, right: 18, bottom: 8, top: 4),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(35),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 30, sigmaY: 30),
          child: Container(
            height: dockHeight,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(35),
              // Dual-layer specular refraction gradient border (glows brighter at top edge like genuine curved liquid glass)
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Colors.white.withValues(alpha: 0.38),
                  Colors.white.withValues(alpha: 0.14),
                  Colors.white.withValues(alpha: 0.06),
                ],
                stops: const [0.0, 0.45, 1.0],
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.55),
                  blurRadius: 26,
                  offset: const Offset(0, 10),
                ),
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.25),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            padding: const EdgeInsets.all(1.0), // 1px specular gradient rim
            child: Container(
              decoration: BoxDecoration(
                // Semi-translucent dark liquid acrylic tint
                color: const Color(0xB813151D),
                borderRadius: BorderRadius.circular(34),
              ),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final totalWidth = constraints.maxWidth;
                  final slotWidth = totalWidth / navItems.length;
                  final pillWidth = slotWidth - 12;

                  return Stack(
                    alignment: Alignment.centerLeft,
                    children: [
                      // 1. Fluid Sliding Liquid Glass Pill Glider (morphs & slides smoothly across tabs)
                      AnimatedPositioned(
                        duration: const Duration(milliseconds: 380),
                        curve: Curves.easeOutBack,
                        left: _currentIndex * slotWidth + 6,
                        top: (dockHeight - 2.0 - pillHeight) / 2,
                        width: pillWidth,
                        height: pillHeight,
                        child: Container(
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(21),
                            gradient: const LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [
                                Color(0xFF3E4350),
                                Color(0xFF262832),
                              ],
                            ),
                            border: Border.all(
                              color: Colors.white.withValues(alpha: 0.26),
                              width: 1.0,
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.45),
                                blurRadius: 10,
                                offset: const Offset(0, 3),
                              ),
                              BoxShadow(
                                color: Colors.white.withValues(alpha: 0.08),
                                blurRadius: 3,
                                offset: const Offset(0, -1),
                              ),
                            ],
                          ),
                        ),
                      ),

                      // 2. Tab Items Row with interactive scale bounce & haptic feedback
                      Row(
                        children: List.generate(navItems.length, (idx) {
                          final isSelected = _currentIndex == idx;
                          final (unselectedIcon, selectedIcon, _) = navItems[idx];

                          return Expanded(
                            child: GestureDetector(
                              onTap: () => _selectTab(idx),
                              behavior: HitTestBehavior.opaque,
                              child: Center(
                                child: AnimatedScale(
                                  scale: isSelected ? 1.15 : 0.94,
                                  duration: const Duration(milliseconds: 280),
                                  curve: Curves.easeOutBack,
                                  child: AnimatedOpacity(
                                    opacity: isSelected ? 1.0 : 0.65,
                                    duration: const Duration(milliseconds: 200),
                                    child: Icon(
                                      isSelected ? selectedIcon : unselectedIcon,
                                      color: isSelected ? Colors.white : Colors.white.withValues(alpha: 0.82),
                                      size: 24,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          );
                        }),
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}
