import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/playlist.dart';
import '../models/track.dart';
import '../services/audio_player_manager.dart';
import '../services/playlist_importer_service.dart';
import '../services/storage_service.dart';
import '../theme/app_theme.dart';
import '../utils/responsive_layout.dart';
import '../widgets/import_youtube_dialog.dart';
import '../widgets/optimized_image.dart';
import '../widgets/tactile_scale_tap.dart';
import 'playlist_detail_view.dart';

class LibraryView extends StatefulWidget {
  final AudioPlayerManager player;

  const LibraryView({
    super.key,
    required this.player,
  });

  @override
  State<LibraryView> createState() => _LibraryViewState();
}

class _LibraryViewState extends State<LibraryView> {
  final StorageService _storage = StorageService();
  final PlaylistImporterService _importer = PlaylistImporterService();

  List<Track> _likedTracks = [];
  List<Playlist> _playlists = [];
  bool _isLoading = true;
  String _activeFilter = 'Playlists'; // Playlists, Albums, Artists
  String _sortBy = 'Recents'; // Recents, Recently Added, Alphabetical
  bool _isGridView = false;

  @override
  void initState() {
    super.initState();
    _loadLibrary();
    StorageService.playlistRevision.addListener(_loadLibrary);
  }

  @override
  void dispose() {
    StorageService.playlistRevision.removeListener(_loadLibrary);
    super.dispose();
  }

  Future<void> _loadLibrary() async {
    final liked = await _storage.getLikedTracks();
    final playlists = await _storage.getPlaylists();
    final sorted = [
      ...playlists.where((p) => p.isPublicFeatured),
      ...playlists.where((p) => !p.isPublicFeatured),
    ];
    if (mounted) {
      setState(() {
        _likedTracks = liked;
        _playlists = sorted;
        _isLoading = false;
      });
    }
  }

  void _createPlaylist() {
    final controller = TextEditingController(text: 'Playlist #${_playlists.length + 1}');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF1E1E24),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Beri nama playlist kamu', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
        content: TextField(
          controller: controller,
          style: const TextStyle(color: Colors.white),
          decoration: InputDecoration(
            hintText: 'Nama Playlist',
            hintStyle: const TextStyle(color: AppTheme.textMuted),
            filled: true,
            fillColor: const Color(0xFF121216),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
          ),
        ),
        actions: [
          TextButton(
            child: const Text('Batal', style: TextStyle(color: AppTheme.textMuted)),
            onPressed: () => Navigator.pop(ctx),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.primaryAzure,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
            child: const Text('Buat', style: TextStyle(color: Colors.black, fontWeight: FontWeight.bold)),
            onPressed: () async {
              if (controller.text.trim().isNotEmpty) {
                final newPl = Playlist(
                  id: 'pl-${DateTime.now().millisecondsSinceEpoch}',
                  name: controller.text.trim(),
                  cover: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=400',
                  tracks: [],
                );
                final updated = [..._playlists, newPl];
                await _storage.savePlaylists(updated);
                setState(() => _playlists = updated);
              }
              if (ctx.mounted) Navigator.pop(ctx);
            },
          ),
        ],
      ),
    );
  }

  void _showSortOptions() {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1E1E24),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: 12),
              Container(width: 36, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2))),
              const SizedBox(height: 16),
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 16),
                child: Text('Urutkan Berdasarkan', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
              ),
              const SizedBox(height: 8),
              ListTile(
                title: const Text('Terakhir Diputar (Recents)', style: TextStyle(color: Colors.white)),
                trailing: _sortBy == 'Recents' ? const Icon(Icons.check, color: AppTheme.primaryAzure) : null,
                onTap: () {
                  setState(() => _sortBy = 'Recents');
                  Navigator.pop(context);
                },
              ),
              ListTile(
                title: const Text('Baru Ditambahkan (Recently Added)', style: TextStyle(color: Colors.white)),
                trailing: _sortBy == 'Recently Added' ? const Icon(Icons.check, color: AppTheme.primaryAzure) : null,
                onTap: () {
                  setState(() => _sortBy = 'Recently Added');
                  Navigator.pop(context);
                },
              ),
              ListTile(
                title: const Text('Abjad (Alphabetical)', style: TextStyle(color: Colors.white)),
                trailing: _sortBy == 'Alphabetical' ? const Icon(Icons.check, color: AppTheme.primaryAzure) : null,
                onTap: () {
                  setState(() => _sortBy = 'Alphabetical');
                  Navigator.pop(context);
                },
              ),
              const SizedBox(height: 12),
            ],
          ),
        );
      },
    );
  }

  void _showPlaylistMenu(Playlist pl) {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1E1E24),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: 12),
              Container(width: 36, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2))),
              const SizedBox(height: 16),
              ListTile(
                leading: ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: _buildPlaylistArtwork(pl, 48),
                ),
                title: Text(pl.name, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                subtitle: Text('${pl.tracks.length} lagu', style: const TextStyle(color: AppTheme.textMuted, fontSize: 12)),
              ),
              const Divider(color: Colors.white12),
              ListTile(
                leading: const Icon(Icons.play_circle_fill, color: AppTheme.primaryAzure),
                title: const Text('Putar Semua Lagu', style: TextStyle(color: Colors.white)),
                onTap: () {
                  Navigator.pop(context);
                  if (pl.tracks.isNotEmpty) {
                    widget.player.playTrack(pl.tracks.first, pl.tracks);
                  }
                },
              ),
              ListTile(
                leading: const Icon(Icons.share, color: AppTheme.primaryAzure),
                title: const Text('Ekspor JSON Playlist', style: TextStyle(color: Colors.white)),
                onTap: () async {
                  Navigator.pop(context);
                  final jsonStr = _importer.exportToJson(pl);
                  await Clipboard.setData(ClipboardData(text: jsonStr));
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('JSON playlist disalin!'), behavior: SnackBarBehavior.floating),
                    );
                  }
                },
              ),
              if (!pl.isPublicFeatured)
                ListTile(
                  leading: const Icon(Icons.delete_outline, color: Colors.redAccent),
                  title: const Text('Hapus Playlist', style: TextStyle(color: Colors.redAccent)),
                  onTap: () async {
                    Navigator.pop(context);
                    final updated = _playlists.where((p) => p.id != pl.id).toList();
                    await _storage.savePlaylists(updated);
                    await _loadLibrary();
                  },
                ),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
  }

  // Spotify 4-Grid Collage Artwork generation
  Widget _buildPlaylistArtwork(Playlist pl, double size) {
    if (pl.tracks.length >= 4) {
      final half = size / 2;
      return Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: const Color(0xFF242426),
          borderRadius: BorderRadius.circular(4),
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          children: [
            Row(
              children: [
                OptimizedImage(imageUrl: pl.tracks[0].artwork, width: half, height: half, memCacheWidth: 60, memCacheHeight: 60),
                OptimizedImage(imageUrl: pl.tracks[1].artwork, width: half, height: half, memCacheWidth: 60, memCacheHeight: 60),
              ],
            ),
            Row(
              children: [
                OptimizedImage(imageUrl: pl.tracks[2].artwork, width: half, height: half, memCacheWidth: 60, memCacheHeight: 60),
                OptimizedImage(imageUrl: pl.tracks[3].artwork, width: half, height: half, memCacheWidth: 60, memCacheHeight: 60),
              ],
            ),
          ],
        ),
      );
    } else if (pl.tracks.isNotEmpty) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(4),
        child: OptimizedImage(imageUrl: pl.tracks.first.artwork, width: size, height: size, memCacheWidth: 100, memCacheHeight: 100),
      );
    } else {
      return Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: const Color(0xFF242426), borderRadius: BorderRadius.circular(4)),
        child: const Icon(Icons.music_note, color: Colors.white38),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF121212),
      body: Stack(
        children: [
          // Ambient Mesh Top Glow matching HomeView
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 240,
            child: IgnorePointer(
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      const Color(0xFF00A3FF).withValues(alpha: 0.24),
                      const Color(0xFF161F2E).withValues(alpha: 0.15),
                      const Color(0xFF121212),
                    ],
                    stops: const [0.0, 0.55, 1.0],
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
            bottom: false,
            child: Column(
              children: [
                // Top Bar: "Your Library", Search, Add - NO PROFILE ICON!
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 32,
                            height: 32,
                            decoration: const BoxDecoration(
                              color: AppTheme.primaryAzure,
                              shape: BoxShape.circle,
                            ),
                            child: const Center(
                              child: Text(
                                'M',
                                style: TextStyle(color: Colors.black, fontSize: 15, fontWeight: FontWeight.w900),
                              ),
                            ),
                          ),
                      const SizedBox(width: 10),
                      const Text(
                        'Koleksi Kamu',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 24,
                          fontWeight: FontWeight.w900,
                          letterSpacing: -0.5,
                        ),
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      IconButton(
                        icon: const Icon(Icons.file_download_outlined, color: AppTheme.primaryAzure, size: 24),
                        tooltip: 'Import Lagu dari YouTube',
                        onPressed: () {
                          HapticFeedback.lightImpact();
                          showImportYouTubeDialog(
                            context: context,
                            player: widget.player,
                            onPlaylistModified: _loadLibrary,
                          );
                        },
                      ),
                      IconButton(
                        icon: const Icon(Icons.add, color: Colors.white, size: 28),
                        tooltip: 'Buat Playlist',
                        onPressed: _createPlaylist,
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // Filter Pills Row ("Playlists", "Albums", "Artists")
            Container(
              height: 38,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: ['Playlists', 'Albums', 'Artists'].map((filter) {
                  final isSelected = _activeFilter == filter;
                  return Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: GestureDetector(
                      onTap: () => setState(() => _activeFilter = filter),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                        decoration: BoxDecoration(
                          color: isSelected ? AppTheme.primaryAzure : const Color(0xFF242428),
                          borderRadius: BorderRadius.circular(20),
                          border: isSelected ? null : Border.all(color: Colors.white.withValues(alpha: 0.08)),
                        ),
                        child: Text(
                          filter,
                          style: TextStyle(
                            color: isSelected ? Colors.black : Colors.white,
                            fontSize: 12.5,
                            fontWeight: isSelected ? FontWeight.bold : FontWeight.w600,
                          ),
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),
            ),

            const SizedBox(height: 8),

            // Sort & View Toggle Row (Recents with arrow + Grid toggle)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  GestureDetector(
                    onTap: _showSortOptions,
                    child: Row(
                      children: [
                        const Icon(Icons.swap_vert, color: Colors.white70, size: 18),
                        const SizedBox(width: 4),
                        Text(
                          _sortBy,
                          style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: Icon(_isGridView ? Icons.view_list_rounded : Icons.grid_view_rounded, color: Colors.white70, size: 20),
                    onPressed: () => setState(() => _isGridView = !_isGridView),
                  ),
                ],
              ),
            ),

            // Main List / Grid (Responsive multi-column on iPads & tablets)
            Expanded(
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator(color: AppTheme.primaryAzure))
                  : Builder(
                      builder: (context) {
                        final width = MediaQuery.sizeOf(context).width;
                        final hPad = ResponsiveLayout.horizontalPadding(width);
                        final cols = ResponsiveLayout.cardGridColumns(width);
                        final showGrid = _isGridView || width >= ResponsiveLayout.wideTabletBreakpoint;

                        return showGrid
                            ? Center(
                                child: ConstrainedBox(
                                  constraints: const BoxConstraints(maxWidth: 1200),
                                  child: GridView(
                                    padding: EdgeInsets.fromLTRB(hPad, 4, hPad, 150),
                                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                      crossAxisCount: cols,
                                      crossAxisSpacing: 16,
                                      mainAxisSpacing: 18,
                                      childAspectRatio: 0.78,
                                    ),
                                    children: [
                                      TactileScaleTap(
                                        onTap: () {
                                          final likedPl = Playlist(
                                            id: 'liked-songs',
                                            name: 'Lagu yang Disukai',
                                            description: '${_likedTracks.length} lagu favoritmu',
                                            cover: _likedTracks.isNotEmpty
                                                ? _likedTracks.first.artwork
                                                : 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=400',
                                            tracks: _likedTracks,
                                          );
                                          Navigator.push(
                                            context,
                                            MaterialPageRoute(
                                              builder: (_) => PlaylistDetailView(
                                                playlist: likedPl,
                                                player: widget.player,
                                                onPlaylistChanged: _loadLibrary,
                                              ),
                                            ),
                                          );
                                        },
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            AspectRatio(
                                              aspectRatio: 1,
                                              child: Container(
                                                decoration: BoxDecoration(
                                                  gradient: const LinearGradient(
                                                    begin: Alignment.topLeft,
                                                    end: Alignment.bottomRight,
                                                    colors: [Color(0xFF450AF5), Color(0xFF8E8EE5)],
                                                  ),
                                                  borderRadius: BorderRadius.circular(10),
                                                ),
                                                child: const Icon(Icons.favorite_rounded, color: Colors.white, size: 46),
                                              ),
                                            ),
                                            const SizedBox(height: 8),
                                            const Text(
                                              'Lagu yang Disukai',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.bold),
                                            ),
                                            Text(
                                              'Playlist • ${_likedTracks.length} lagu',
                                              style: const TextStyle(color: AppTheme.textMuted, fontSize: 11.5),
                                            ),
                                          ],
                                        ),
                                      ),
                                      ..._playlists.map((pl) {
                                        return TactileScaleTap(
                                          onTap: () {
                                            Navigator.push(
                                              context,
                                              MaterialPageRoute(
                                                builder: (_) => PlaylistDetailView(
                                                  playlist: pl,
                                                  player: widget.player,
                                                  onPlaylistChanged: _loadLibrary,
                                                ),
                                              ),
                                            );
                                          },
                                          onLongPress: () => _showPlaylistMenu(pl),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              AspectRatio(
                                                aspectRatio: 1,
                                                child: _buildPlaylistArtwork(pl, 240),
                                              ),
                                              const SizedBox(height: 8),
                                              Text(
                                                pl.name,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.bold),
                                              ),
                                              Text(
                                                pl.isPublicFeatured
                                                    ? 'Playlist Publik • ${pl.tracks.length} lagu'
                                                    : 'Playlist • ${pl.tracks.length} lagu',
                                                style: const TextStyle(color: AppTheme.textMuted, fontSize: 11.5),
                                              ),
                                            ],
                                          ),
                                        );
                                      }),
                                    ],
                                  ),
                                ),
                              )
                            : ListView(
                                padding: EdgeInsets.fromLTRB(hPad, 4, hPad, 150),
                          children: [
                            // Pinned: "Lagu yang Disukai" Card
                            InkWell(
                              onTap: () {
                                final likedPl = Playlist(
                                  id: 'liked-songs',
                                  name: 'Lagu yang Disukai',
                                  description: '${_likedTracks.length} lagu favoritmu',
                                  cover: _likedTracks.isNotEmpty
                                      ? _likedTracks.first.artwork
                                      : 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=400',
                                  tracks: _likedTracks,
                                );
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => PlaylistDetailView(
                                      playlist: likedPl,
                                      player: widget.player,
                                      onPlaylistChanged: _loadLibrary,
                                    ),
                                  ),
                                );
                              },
                              borderRadius: BorderRadius.circular(8),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(vertical: 6),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 60,
                                      height: 60,
                                      decoration: BoxDecoration(
                                        gradient: const LinearGradient(
                                          begin: Alignment.topLeft,
                                          end: Alignment.bottomRight,
                                          colors: [Color(0xFF450AF5), Color(0xFF8E8EE5)],
                                        ),
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: const Icon(Icons.favorite, color: Colors.white, size: 28),
                                    ),
                                    const SizedBox(width: 14),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          const Text(
                                            'Lagu yang Disukai',
                                            style: TextStyle(
                                              color: Colors.white,
                                              fontSize: 16,
                                              fontWeight: FontWeight.bold,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Row(
                                            children: [
                                              const Icon(Icons.push_pin, color: AppTheme.primaryAzure, size: 13),
                                              const SizedBox(width: 4),
                                              Text(
                                                'Playlist • ${_likedTracks.length} lagu',
                                                style: const TextStyle(
                                                  color: AppTheme.textMuted,
                                                  fontSize: 13,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),

                        // Playlists List
                        ..._playlists.map((pl) {
                          return InkWell(
                            onTap: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => PlaylistDetailView(
                                    playlist: pl,
                                    player: widget.player,
                                    onPlaylistChanged: _loadLibrary,
                                  ),
                                ),
                              );
                            },
                            onLongPress: () => _showPlaylistMenu(pl),
                            borderRadius: BorderRadius.circular(6),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 6),
                              child: Row(
                                children: [
                                  _buildPlaylistArtwork(pl, 60),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          pl.name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 16,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          pl.isPublicFeatured
                                              ? '🌐 Playlist Publik • ${pl.tracks.length} lagu'
                                              : 'Playlist • McTify • ${pl.tracks.length} lagu',
                                          style: TextStyle(
                                            color: pl.isPublicFeatured ? AppTheme.primaryAzure : AppTheme.textMuted,
                                            fontSize: 13,
                                            fontWeight: pl.isPublicFeatured ? FontWeight.w600 : FontWeight.normal,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  IconButton(
                                    icon: const Icon(Icons.more_horiz, color: Colors.white60, size: 20),
                                    onPressed: () => _showPlaylistMenu(pl),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }),
                      ],
                    );
                      },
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
