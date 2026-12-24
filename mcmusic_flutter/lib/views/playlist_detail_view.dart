import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/playlist.dart';
import '../models/track.dart';
import '../services/audio_player_manager.dart';
import '../services/music_api_service.dart';
import '../services/playlist_importer_service.dart';
import '../services/storage_service.dart';
import '../theme/app_theme.dart';
import '../utils/artwork_palette.dart';
import '../utils/responsive_layout.dart';
import '../widgets/optimized_image.dart';
import '../widgets/mini_player.dart';
import '../widgets/track_action_sheet.dart';

enum PlaylistSortOption {
  custom('Urutan Kustom'),
  title('Judul (A - Z)'),
  artist('Nama Artis (A - Z)'),
  durationDesc('Durasi Terlama'),
  durationAsc('Durasi Terpendek');

  final String label;
  const PlaylistSortOption(this.label);
}

class PlaylistDetailView extends StatefulWidget {
  final Playlist playlist;
  final AudioPlayerManager player;
  final VoidCallback? onPlaylistChanged;
  final bool isVirtualMix;

  const PlaylistDetailView({
    super.key,
    required this.playlist,
    required this.player,
    this.onPlaylistChanged,
    this.isVirtualMix = false,
  });

  @override
  State<PlaylistDetailView> createState() => _PlaylistDetailViewState();
}

class _PlaylistDetailViewState extends State<PlaylistDetailView> {
  final StorageService _storage = StorageService();
  final PlaylistImporterService _importer = PlaylistImporterService();
  final MusicApiService _apiService = MusicApiService();

  late Playlist _currentPlaylist;
  String _filterQuery = '';
  PlaylistSortOption _sortOption = PlaylistSortOption.custom;
  final TextEditingController _searchCtrl = TextEditingController();
  bool _isLiked = false;
  bool _isMixSaved = false;
  ArtworkColors _headerPalette = ArtworkColors.fallbackDefault;
  String? _lastCheckedTrackId;

  @override
  void initState() {
    super.initState();
    widget.player.addListener(_onPlayerStateChanged);
    _checkLikedStatus();
    ArtworkPalette.extract(widget.playlist.cover, seed: widget.playlist.name).then((pal) {
      if (mounted) setState(() => _headerPalette = pal);
    });
    if (widget.isVirtualMix) {
      _storage.getPlaylists().then((pls) {
        if (mounted) {
          setState(() {
            _isMixSaved = pls.any((p) => p.name.toLowerCase() == widget.playlist.name.toLowerCase());
          });
        }
      });
    }
    // Auto-clean any duplicate tracks that might exist in storage (preferring videoId for YouTube imports)
    final seen = <String>{};
    final uniqueTracks = <Track>[];
    bool hadDuplicates = false;
    for (final t in widget.playlist.tracks) {
      final hasVid = t.videoId != null && t.videoId!.trim().isNotEmpty;
      final key = hasVid
          ? 'vid_${t.videoId!.trim()}'
          : '${t.title.trim().toLowerCase()}_${t.artist.trim().toLowerCase()}';
      if (!seen.contains(key)) {
        seen.add(key);
        uniqueTracks.add(t);
      } else {
        hadDuplicates = true;
      }
    }
    if (hadDuplicates) {
      _currentPlaylist = Playlist(
        id: widget.playlist.id,
        name: widget.playlist.name,
        cover: widget.playlist.cover,
        tracks: uniqueTracks,
      );
      _cleanDuplicatesInStorage(_currentPlaylist);
    } else {
      _currentPlaylist = widget.playlist;
    }
    if (_currentPlaylist.tracks.isNotEmpty) {
      widget.player.prewarmTracks(_currentPlaylist.tracks.take(2).toList());
    }
  }

  Future<void> _cleanDuplicatesInStorage(Playlist cleanedPl) async {
    final allPl = await _storage.getPlaylists();
    final idx = allPl.indexWhere((p) => p.id == cleanedPl.id);
    if (idx != -1) {
      allPl[idx] = cleanedPl;
      await _storage.savePlaylists(allPl);
      widget.onPlaylistChanged?.call();
    }
  }

  void _onPlayerStateChanged() {
    _checkLikedStatus();
  }

  void _checkLikedStatus() async {
    final track = widget.player.currentTrack;
    if (track != null && track.id != _lastCheckedTrackId) {
      _lastCheckedTrackId = track.id;
      final liked = await _storage.isTrackLiked(track.id);
      if (mounted) setState(() => _isLiked = liked);
    }
  }

  void _toggleLike() async {
    final track = widget.player.currentTrack;
    if (track != null) {
      await _storage.toggleLikeTrack(track);
      if (mounted) setState(() => _isLiked = !_isLiked);
    }
  }

  @override
  void dispose() {
    widget.player.removeListener(_onPlayerStateChanged);
    _searchCtrl.dispose();
    super.dispose();
  }

  String _formatDuration(int seconds) {
    final mins = seconds ~/ 60;
    final secs = seconds % 60;
    return '$mins:${secs < 10 ? '0' : ''}$secs';
  }

  String get _totalDurationFormatted {
    final totalSec = _currentPlaylist.tracks.fold<int>(0, (sum, t) => sum + t.duration);
    final hours = totalSec ~/ 3600;
    final mins = (totalSec % 3600) ~/ 60;
    if (hours > 0) {
      return '$hours jam $mins menit';
    }
    return '$mins menit';
  }

  Future<void> _saveVirtualMixToLibrary() async {
    HapticFeedback.lightImpact();
    final existing = await _storage.getPlaylists();
    if (existing.any((p) => p.name.toLowerCase() == _currentPlaylist.name.toLowerCase())) {
      if (mounted) setState(() => _isMixSaved = true);
      return;
    }
    final savedPl = Playlist(
      id: 'pl-mix-${DateTime.now().millisecondsSinceEpoch}',
      name: _currentPlaylist.name,
      description: _currentPlaylist.description,
      cover: _currentPlaylist.cover,
      tracks: _currentPlaylist.tracks,
    );
    await _storage.savePlaylists([...existing, savedPl]);
    widget.onPlaylistChanged?.call();
    if (mounted) {
      setState(() => _isMixSaved = true);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('"${_currentPlaylist.name}" disimpan ke Koleksi Kamu!'),
          duration: const Duration(milliseconds: 1400),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  void _playAll(List<Track> targetTracks, {bool shuffle = false}) {
    if (targetTracks.isEmpty) return;
    HapticFeedback.mediumImpact();
    if (shuffle) {
      widget.player.shufflePlayPlaylist(targetTracks);
    } else {
      widget.player.playTrack(targetTracks.first, targetTracks);
    }
  }

  Future<void> _reorderTrack(int oldIndex, int newIndex) async {
    if (_sortOption != PlaylistSortOption.custom || _filterQuery.isNotEmpty || widget.isVirtualMix) return;
    HapticFeedback.selectionClick();
    final updatedTracks = List<Track>.from(_currentPlaylist.tracks);
    if (oldIndex < newIndex) newIndex -= 1;
    if (oldIndex < 0 || oldIndex >= updatedTracks.length || newIndex < 0 || newIndex >= updatedTracks.length) return;
    final moved = updatedTracks.removeAt(oldIndex);
    updatedTracks.insert(newIndex, moved);

    final updatedPl = Playlist(
      id: _currentPlaylist.id,
      name: _currentPlaylist.name,
      description: _currentPlaylist.description,
      cover: _currentPlaylist.cover,
      tracks: updatedTracks,
    );
    setState(() {
      _currentPlaylist = updatedPl;
    });
    if (_currentPlaylist.id == 'pl-liked') {
      await _storage.saveLikedTracks(updatedTracks);
    } else {
      await _storage.reorderPlaylistTracks(_currentPlaylist.id, updatedTracks);
    }
    widget.onPlaylistChanged?.call();
  }

  Future<void> _removeTrackFromPlaylist(Track track) async {
    final updatedTracks = _currentPlaylist.tracks.where((t) => t.id != track.id).toList();
    final updatedPl = Playlist(
      id: _currentPlaylist.id,
      name: _currentPlaylist.name,
      cover: _currentPlaylist.cover,
      tracks: updatedTracks,
    );

    final allPlaylists = await _storage.getPlaylists();
    final idx = allPlaylists.indexWhere((p) => p.id == _currentPlaylist.id);
    if (idx != -1) {
      allPlaylists[idx] = updatedPl;
      await _storage.savePlaylists(allPlaylists);
    }

    setState(() {
      _currentPlaylist = updatedPl;
    });
    widget.onPlaylistChanged?.call();

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('"${track.title}" dihapus dari playlist.'),
          backgroundColor: const Color(0xFF141923),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  void _openAddSongsModal() {
    final searchAddCtrl = TextEditingController();
    List<Track> searchResults = [];
    bool isSearching = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Container(
              height: MediaQuery.of(context).size.height * 0.85,
              decoration: const BoxDecoration(
                color: Color(0xFF101726),
                borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              ),
              child: SafeArea(
                top: false,
                child: Column(
                  children: [
                    const SizedBox(height: 12),
                    Container(width: 36, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2))),
                    const SizedBox(height: 14),
                    const Text('Tambah Lagu ke Playlist', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: TextField(
                        controller: searchAddCtrl,
                        style: const TextStyle(color: Colors.white),
                        decoration: InputDecoration(
                          hintText: 'Cari judul lagu atau nama artis...',
                          hintStyle: const TextStyle(color: Colors.white38, fontSize: 13),
                          prefixIcon: const Icon(Icons.search, color: AppTheme.primaryAzure),
                          filled: true,
                          fillColor: const Color(0xFF141F33),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                        ),
                        onSubmitted: (q) async {
                          if (q.trim().isEmpty) return;
                          setModalState(() => isSearching = true);
                          final results = await _apiService.searchTracks(q.trim());
                          setModalState(() {
                            searchResults = results;
                            isSearching = false;
                          });
                        },
                      ),
                    ),
                    const SizedBox(height: 10),
                    Expanded(
                      child: isSearching
                          ? const Center(child: CircularProgressIndicator(color: AppTheme.primaryAzure))
                          : ListView.builder(
                              itemCount: searchResults.length,
                              itemBuilder: (context, i) {
                                final t = searchResults[i];
                                final isAlreadyIn = _currentPlaylist.tracks.any((item) => item.id == t.id);

                                return ListTile(
                                  leading: OptimizedImage(imageUrl: t.artwork, width: 44, height: 44, borderRadius: BorderRadius.circular(6)),
                                  title: Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                                  subtitle: Text(t.artist, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: AppTheme.textMuted, fontSize: 11)),
                                  trailing: IconButton(
                                    icon: Icon(isAlreadyIn ? Icons.check_circle : Icons.add_circle, color: isAlreadyIn ? AppTheme.primaryAzure : Colors.white70),
                                    onPressed: isAlreadyIn
                                        ? null
                                        : () async {
                                            HapticFeedback.lightImpact();
                                            final updatedTracks = [..._currentPlaylist.tracks, t];
                                            final updatedPl = Playlist(
                                              id: _currentPlaylist.id,
                                              name: _currentPlaylist.name,
                                              cover: _currentPlaylist.cover,
                                              tracks: updatedTracks,
                                            );
                                            final allPl = await _storage.getPlaylists();
                                            final idx = allPl.indexWhere((p) => p.id == _currentPlaylist.id);
                                            if (idx != -1) {
                                              allPl[idx] = updatedPl;
                                              await _storage.savePlaylists(allPl);
                                            }
                                            setState(() => _currentPlaylist = updatedPl);
                                            setModalState(() {});
                                            widget.onPlaylistChanged?.call();
                                          },
                                  ),
                                );
                              },
                            ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  void _openEditPlaylistDialog() {
    final nameCtrl = TextEditingController(text: _currentPlaylist.name);
    final coverCtrl = TextEditingController(text: _currentPlaylist.cover);
    String previewCover = _currentPlaylist.cover;

    showDialog(
      context: context,
      builder: (dialogCtx) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              backgroundColor: const Color(0xFF141923),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: const BorderSide(color: Colors.white12)),
              title: Row(
                children: const [
                  Icon(Icons.edit_note_rounded, color: AppTheme.primaryAzure, size: 24),
                  SizedBox(width: 8),
                  Text('Edit Playlist', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),
                ],
              ),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Center(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: OptimizedImage(
                          imageUrl: previewCover,
                          width: 100,
                          height: 100,
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: nameCtrl,
                      style: const TextStyle(color: Colors.white, fontSize: 14),
                      decoration: InputDecoration(
                        labelText: 'Nama Playlist',
                        labelStyle: const TextStyle(color: Colors.white60, fontSize: 12),
                        filled: true,
                        fillColor: const Color(0xFF1B2232),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: coverCtrl,
                      style: const TextStyle(color: Colors.white, fontSize: 13),
                      decoration: InputDecoration(
                        labelText: 'URL Foto Sampul',
                        labelStyle: const TextStyle(color: Colors.white60, fontSize: 12),
                        filled: true,
                        fillColor: const Color(0xFF1B2232),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                        suffixIcon: IconButton(
                          icon: const Icon(Icons.refresh, color: AppTheme.primaryAzure, size: 20),
                          tooltip: 'Pratinjau Foto',
                          onPressed: () {
                            setDialogState(() {
                              previewCover = coverCtrl.text.trim();
                            });
                          },
                        ),
                      ),
                      onChanged: (val) {
                        setDialogState(() {
                          previewCover = val.trim();
                        });
                      },
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(dialogCtx),
                  child: const Text('Batal', style: TextStyle(color: Colors.white60)),
                ),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.primaryAzure,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: () async {
                    final newName = nameCtrl.text.trim();
                    final rawCover = coverCtrl.text.trim();
                    if (newName.isEmpty) return;

                    final sanitizedCover = rawCover.isNotEmpty ? Track.toHighResArtwork(rawCover) : '';
                    final effectiveCover = sanitizedCover.isNotEmpty ? sanitizedCover : _currentPlaylist.cover;

                    final updated = await _storage.updatePlaylistDetails(
                      _currentPlaylist.id,
                      name: newName,
                      cover: effectiveCover,
                    );

                    if (updated != null && mounted) {
                      setState(() {
                        _currentPlaylist = updated;
                      });
                      ArtworkPalette.extract(updated.cover, seed: updated.name).then((pal) {
                        if (mounted) setState(() => _headerPalette = pal);
                      });
                      widget.onPlaylistChanged?.call();
                    }
                    if (dialogCtx.mounted) Navigator.pop(dialogCtx);
                  },
                  child: const Text('Simpan'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  void _showTrackMenu(Track track) {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF141923),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: 12),
              Container(width: 36, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2))),
              const SizedBox(height: 12),
              ListTile(
                leading: OptimizedImage(imageUrl: track.artwork, width: 44, height: 44, borderRadius: BorderRadius.circular(6)),
                title: Text(track.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                subtitle: Text(track.artist, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: AppTheme.textMuted, fontSize: 12)),
              ),
              const Divider(color: Colors.white12),
              ListTile(
                leading: const Icon(Icons.playlist_play, color: AppTheme.primaryAzure),
                title: const Text('Putar Selanjutnya', style: TextStyle(color: Colors.white)),
                onTap: () {
                  Navigator.pop(context);
                  widget.player.addToNext(track);
                  HapticFeedback.lightImpact();
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Ditambahkan untuk diputar selanjutnya!'), duration: Duration(milliseconds: 900), behavior: SnackBarBehavior.floating),
                  );
                },
              ),
              ListTile(
                leading: const Icon(Icons.queue_music, color: AppTheme.primaryAzure),
                title: const Text('Tambahkan ke Antrean', style: TextStyle(color: Colors.white)),
                onTap: () {
                  Navigator.pop(context);
                  widget.player.addToQueue(track);
                  HapticFeedback.lightImpact();
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Lagu masuk ke antrean!'), duration: Duration(milliseconds: 900), behavior: SnackBarBehavior.floating),
                  );
                },
              ),
              ListTile(
                leading: const Icon(Icons.add_circle_outline, color: Colors.white),
                title: const Text('Tambahkan ke Playlist Lain', style: TextStyle(color: Colors.white)),
                onTap: () {
                  Navigator.pop(context);
                  showTrackActionSheet(
                    context: context,
                    track: track,
                    player: widget.player,
                    onPlaylistModified: () {
                      widget.onPlaylistChanged?.call();
                    },
                  );
                },
              ),
              ListTile(
                leading: const Icon(Icons.delete_outline, color: Colors.redAccent),
                title: const Text('Hapus dari Playlist', style: TextStyle(color: Colors.redAccent)),
                onTap: () {
                  Navigator.pop(context);
                  _removeTrackFromPlaylist(track);
                },
              ),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final filteredTracks = (_filterQuery.isEmpty
        ? List<Track>.from(_currentPlaylist.tracks)
        : _currentPlaylist.tracks.where((t) {
            final q = _filterQuery.toLowerCase();
            return t.title.toLowerCase().contains(q) || t.artist.toLowerCase().contains(q);
          }).toList());

    if (_sortOption == PlaylistSortOption.title) {
      filteredTracks.sort((a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()));
    } else if (_sortOption == PlaylistSortOption.artist) {
      filteredTracks.sort((a, b) => a.artist.toLowerCase().compareTo(b.artist.toLowerCase()));
    } else if (_sortOption == PlaylistSortOption.durationDesc) {
      filteredTracks.sort((a, b) => b.duration.compareTo(a.duration));
    } else if (_sortOption == PlaylistSortOption.durationAsc) {
      filteredTracks.sort((a, b) => a.duration.compareTo(b.duration));
    }

    final isTablet = ResponsiveLayout.isTablet(context);
    final hPad = ResponsiveLayout.horizontalPadding(MediaQuery.sizeOf(context).width);

    return Scaffold(
      backgroundColor: const Color(0xFF080C14),
      body: CustomScrollView(
        slivers: [
          // Collapsible Header Sliver (horizontal Spotify-iPad layout on tablets)
          SliverAppBar(
            expandedHeight: isTablet ? 260.0 : 330.0,
            pinned: true,
            backgroundColor: const Color(0xFF0A1220),
            elevation: 0,
            leading: IconButton(
              icon: const Icon(Icons.arrow_back_ios_new, color: Colors.white, size: 20),
              onPressed: () => Navigator.pop(context),
            ),
            actions: [
              if (!_currentPlaylist.isPublicFeatured)
                IconButton(
                  icon: const Icon(Icons.edit_note_rounded, color: Colors.white70, size: 24),
                  tooltip: 'Edit Playlist',
                  onPressed: _openEditPlaylistDialog,
                ),
              IconButton(
                icon: const Icon(Icons.share, color: Colors.white70),
                tooltip: 'Salin JSON',
                onPressed: () async {
                  final json = _importer.exportToJson(_currentPlaylist);
                  await Clipboard.setData(ClipboardData(text: json));
                  if (!context.mounted) return;
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('JSON playlist berhasil disalin ke clipboard!'), behavior: SnackBarBehavior.floating),
                  );
                },
              ),
              if (!_currentPlaylist.isPublicFeatured)
                IconButton(
                  icon: const Icon(Icons.add, color: AppTheme.primaryAzure, size: 26),
                  tooltip: 'Tambah Lagu',
                  onPressed: _openAddSongsModal,
                ),
            ],
            flexibleSpace: FlexibleSpaceBar(
              background: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      _headerPalette.primary,
                      _headerPalette.secondary,
                      const Color(0xFF080C14),
                    ],
                  ),
                ),
                child: SafeArea(
                  child: isTablet
                      ? Center(
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 1120),
                            child: Padding(
                              padding: EdgeInsets.fromLTRB(hPad, 40, hPad, 16),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  GestureDetector(
                                    onTap: _currentPlaylist.isPublicFeatured ? null : _openEditPlaylistDialog,
                                    child: Container(
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(16),
                                        boxShadow: [
                                          BoxShadow(
                                            color: AppTheme.primaryAzure.withAlpha(55),
                                            blurRadius: 30,
                                            offset: const Offset(0, 8),
                                          ),
                                        ],
                                      ),
                                      child: OptimizedImage(
                                        imageUrl: _currentPlaylist.cover,
                                        width: 164,
                                        height: 164,
                                        borderRadius: BorderRadius.circular(16),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 24),
                                  Expanded(
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        if (_currentPlaylist.isPublicFeatured)
                                          Container(
                                            margin: const EdgeInsets.only(bottom: 8),
                                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                                            decoration: BoxDecoration(
                                              color: AppTheme.primaryAzure.withValues(alpha: 0.18),
                                              borderRadius: BorderRadius.circular(12),
                                              border: Border.all(color: AppTheme.primaryAzure.withValues(alpha: 0.45)),
                                            ),
                                            child: const Text(
                                              '🌐 PLAYLIST PUBLIK • BEST WESTERN 2016 - 2018',
                                              style: TextStyle(color: Color(0xFF60A5FA), fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 0.6),
                                            ),
                                          ),
                                        Text(
                                          _currentPlaylist.name,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 34,
                                            fontWeight: FontWeight.w900,
                                            letterSpacing: -0.7,
                                            height: 1.08,
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                        Text(
                                          '${_currentPlaylist.tracks.length} Lagu • $_totalDurationFormatted',
                                          style: const TextStyle(
                                            color: AppTheme.textMuted,
                                            fontSize: 13.5,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        )
                      : Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const SizedBox(height: 20),
                      // Artwork with ambient glow & tap to edit
                      GestureDetector(
                        onTap: _currentPlaylist.isPublicFeatured ? null : _openEditPlaylistDialog,
                        child: Stack(
                          children: [
                            Container(
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(16),
                                boxShadow: [
                                  BoxShadow(
                                    color: AppTheme.primaryAzure.withAlpha(50),
                                    blurRadius: 30,
                                    offset: const Offset(0, 8),
                                  ),
                                ],
                              ),
                              child: OptimizedImage(
                                imageUrl: _currentPlaylist.cover,
                                width: 140,
                                height: 140,
                                borderRadius: BorderRadius.circular(16),
                              ),
                            ),
                            if (!_currentPlaylist.isPublicFeatured)
                              Positioned(
                                bottom: 6,
                                right: 6,
                                child: Container(
                                  padding: const EdgeInsets.all(6),
                                  decoration: BoxDecoration(
                                    color: Colors.black.withValues(alpha: 0.65),
                                    shape: BoxShape.circle,
                                    border: Border.all(color: Colors.white24),
                                  ),
                                  child: const Icon(Icons.edit, size: 14, color: Colors.white),
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                      if (_currentPlaylist.isPublicFeatured)
                        Container(
                          margin: const EdgeInsets.only(bottom: 4),
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                          decoration: BoxDecoration(
                            color: AppTheme.primaryAzure.withValues(alpha: 0.18),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: AppTheme.primaryAzure.withValues(alpha: 0.45)),
                          ),
                          child: const Text(
                            '🌐 PLAYLIST PUBLIK • BEST WESTERN 2016 - 2018',
                            style: TextStyle(color: Color(0xFF60A5FA), fontSize: 9.5, fontWeight: FontWeight.w900, letterSpacing: 0.6),
                          ),
                        ),
                      GestureDetector(
                        onTap: _currentPlaylist.isPublicFeatured ? null : _openEditPlaylistDialog,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Flexible(
                              child: Text(
                                _currentPlaylist.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 22,
                                  fontWeight: FontWeight.w900,
                                  letterSpacing: -0.5,
                                ),
                              ),
                            ),
                            if (!_currentPlaylist.isPublicFeatured) ...[
                              const SizedBox(width: 6),
                              const Icon(Icons.edit, size: 16, color: Colors.white54),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${_currentPlaylist.tracks.length} Lagu • $_totalDurationFormatted',
                        style: const TextStyle(
                          color: AppTheme.textMuted,
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFF16253D),
                          borderRadius: BorderRadius.circular(4),
                          border: Border.all(color: AppTheme.primaryAzure.withAlpha(80)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(Icons.surround_sound, size: 13, color: AppTheme.primaryAzure),
                            SizedBox(width: 4),
                            Text(
                              'DOLBY ATMOS • LOSSLESS',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 9,
                                fontWeight: FontWeight.bold,
                                letterSpacing: 0.8,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),

          // Action Toolbar & Search Bar
          SliverToBoxAdapter(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1120),
                child: Padding(
                  padding: EdgeInsets.symmetric(horizontal: hPad, vertical: 12),
              child: Column(
                children: [
                  Row(
                    children: [
                      // Big Circular Play Button (Electric Azure)
                      GestureDetector(
                        onTap: () => _playAll(filteredTracks, shuffle: false),
                        child: Container(
                          width: 52,
                          height: 52,
                          decoration: BoxDecoration(
                            color: AppTheme.primaryAzure,
                            shape: BoxShape.circle,
                            boxShadow: [
                              BoxShadow(
                                color: AppTheme.primaryAzure.withAlpha(90),
                                blurRadius: 18,
                                spreadRadius: 2,
                              ),
                            ],
                          ),
                          child: const Icon(Icons.play_arrow, color: Colors.black, size: 32),
                        ),
                      ),
                      const SizedBox(width: 14),
                      // Shuffle Button (Spotify Balanced Deck Shuffle)
                      ListenableBuilder(
                        listenable: widget.player,
                        builder: (context, _) => IconButton(
                          icon: Icon(
                            Icons.shuffle_rounded,
                            color: widget.player.isShuffle ? AppTheme.primaryAzure : Colors.white70,
                            size: 26,
                          ),
                          onPressed: () => _playAll(filteredTracks, shuffle: true),
                          tooltip: 'Putar Acak',
                        ),
                      ),
                      if (widget.isVirtualMix)
                        IconButton(
                          icon: Icon(
                            _isMixSaved ? Icons.check_circle_rounded : Icons.add_circle_outline_rounded,
                            color: _isMixSaved ? AppTheme.primaryAzure : Colors.white70,
                            size: 26,
                          ),
                          onPressed: _saveVirtualMixToLibrary,
                          tooltip: _isMixSaved ? 'Tersimpan di Koleksi' : 'Simpan ke Koleksi',
                        )
                      else
                        // Add Songs Button
                        IconButton(
                          icon: const Icon(Icons.add_circle_outline, color: Colors.white70, size: 26),
                          onPressed: _openAddSongsModal,
                          tooltip: 'Tambah Lagu',
                        ),
                      const Spacer(),

                      // Spotify-style Sort Menu Button
                      PopupMenuButton<PlaylistSortOption>(
                        tooltip: 'Urutkan Playlist',
                        color: const Color(0xFF141923),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        initialValue: _sortOption,
                        onSelected: (opt) {
                          HapticFeedback.selectionClick();
                          setState(() => _sortOption = opt);
                        },
                        itemBuilder: (context) => PlaylistSortOption.values.map((opt) {
                          final isSelected = opt == _sortOption;
                          return PopupMenuItem(
                            value: opt,
                            child: Row(
                              children: [
                                Icon(
                                  isSelected ? Icons.check_circle : Icons.radio_button_unchecked,
                                  size: 16,
                                  color: isSelected ? AppTheme.primaryAzure : Colors.white38,
                                ),
                                const SizedBox(width: 10),
                                Text(
                                  opt.label,
                                  style: TextStyle(
                                    color: isSelected ? AppTheme.primaryAzure : Colors.white,
                                    fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                                    fontSize: 13,
                                  ),
                                ),
                              ],
                            ),
                          );
                        }).toList(),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                          margin: const EdgeInsets.only(right: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFF141D2D),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: _sortOption != PlaylistSortOption.custom
                                  ? AppTheme.primaryAzure
                                  : Colors.white12,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.swap_vert,
                                size: 14,
                                color: _sortOption != PlaylistSortOption.custom
                                    ? AppTheme.primaryAzure
                                    : Colors.white70,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                _sortOption == PlaylistSortOption.custom
                                    ? 'Urutkan'
                                    : _sortOption.label,
                                style: TextStyle(
                                  color: _sortOption != PlaylistSortOption.custom
                                      ? AppTheme.primaryAzure
                                      : Colors.white70,
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),

                      // Song counter badge
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: const Color(0xFF141D2D),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: Colors.white12),
                        ),
                        child: Text(
                          '${filteredTracks.length} Lagu',
                          style: const TextStyle(color: AppTheme.primaryAzure, fontSize: 11, fontWeight: FontWeight.bold),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  // Search Filter within Playlist
                  if (_currentPlaylist.tracks.length > 5)
                    TextField(
                      controller: _searchCtrl,
                      style: const TextStyle(color: Colors.white, fontSize: 13),
                      decoration: InputDecoration(
                        filled: true,
                        fillColor: const Color(0xFF121B2C),
                        hintText: 'Cari dalam playlist ini...',
                        hintStyle: const TextStyle(color: Colors.white30, fontSize: 12),
                        prefixIcon: const Icon(Icons.search, color: Colors.white38, size: 18),
                        suffixIcon: _filterQuery.isNotEmpty
                            ? IconButton(
                                icon: const Icon(Icons.close, color: Colors.white38, size: 16),
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() => _filterQuery = '');
                                },
                              )
                            : null,
                        contentPadding: const EdgeInsets.symmetric(vertical: 0, horizontal: 12),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                      ),
                      onChanged: (val) => setState(() => _filterQuery = val.trim()),
                    ),
                ],
              ),
                ),
              ),
            ),
          ),

          // Track List
          if (filteredTracks.isEmpty)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.all(40.0),
                child: Column(
                  children: [
                    const Icon(Icons.music_off, color: Colors.white24, size: 48),
                    const SizedBox(height: 12),
                    Text(
                      _filterQuery.isNotEmpty
                          ? 'Tidak ada lagu yang cocok dengan "$_filterQuery"'
                          : 'Playlist ini masih kosong',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white70, fontWeight: FontWeight.bold, fontSize: 14),
                    ),
                    const SizedBox(height: 8),
                    ElevatedButton.icon(
                      onPressed: _openAddSongsModal,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.primaryAzure,
                        foregroundColor: Colors.black,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      icon: const Icon(Icons.add, size: 18),
                      label: const Text('Tambah Lagu Sekarang', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                    ),
                  ],
                ),
              ),
            )
          else if (_sortOption == PlaylistSortOption.custom && _filterQuery.isEmpty && !widget.isVirtualMix)
            SliverReorderableList(
              itemCount: filteredTracks.length,
              onReorder: _reorderTrack,
              itemBuilder: (context, index) {
                final track = filteredTracks[index];
                final isCurrentlyPlaying = widget.player.currentTrack?.id == track.id;

                return ReorderableDelayedDragStartListener(
                  key: ValueKey('${track.id}_$index'),
                  index: index,
                  child: Material(
                    color: Colors.transparent,
                    child: Container(
                      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
                      decoration: BoxDecoration(
                        color: isCurrentlyPlaying ? const Color(0xFF14243C) : Colors.transparent,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: ListTile(
                        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                        leading: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            SizedBox(
                              width: 22,
                              child: isCurrentlyPlaying
                                  ? const Icon(Icons.graphic_eq, color: AppTheme.primaryAzure, size: 18)
                                  : Text(
                                      '${index + 1}',
                                      style: const TextStyle(color: Colors.white38, fontSize: 12, fontWeight: FontWeight.bold),
                                    ),
                            ),
                            const SizedBox(width: 8),
                            OptimizedImage(
                              imageUrl: track.artwork,
                              width: 44,
                              height: 44,
                              borderRadius: BorderRadius.circular(6),
                            ),
                          ],
                        ),
                        title: Text(
                          track.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: isCurrentlyPlaying ? const Color(0xFF00E5FF) : Colors.white,
                            fontSize: 14,
                            fontWeight: isCurrentlyPlaying ? FontWeight.w900 : FontWeight.w600,
                          ),
                        ),
                        subtitle: Text(
                          '${track.artist} • ${_formatDuration(track.duration)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: AppTheme.textMuted, fontSize: 11),
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            ReorderableDragStartListener(
                              index: index,
                              child: const Padding(
                                padding: EdgeInsets.symmetric(horizontal: 8, vertical: 10),
                                child: Icon(Icons.drag_indicator, color: Colors.white54, size: 22),
                              ),
                            ),
                            IconButton(
                              icon: const Icon(Icons.more_vert, color: Colors.white54, size: 20),
                              onPressed: () => _showTrackMenu(track),
                            ),
                          ],
                        ),
                        onTap: () {
                          HapticFeedback.lightImpact();
                          widget.player.playTrack(track, filteredTracks);
                        },
                      ),
                    ),
                  ),
                );
              },
            )
          else
            SliverList(
              delegate: SliverChildBuilderDelegate(
                (context, index) {
                  final track = filteredTracks[index];
                  final isCurrentlyPlaying = widget.player.currentTrack?.id == track.id;

                  return Container(
                    margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
                    decoration: BoxDecoration(
                      color: isCurrentlyPlaying ? const Color(0xFF14243C) : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                      leading: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          SizedBox(
                            width: 22,
                            child: isCurrentlyPlaying
                                ? const Icon(Icons.graphic_eq, color: AppTheme.primaryAzure, size: 18)
                                : Text(
                                    '${index + 1}',
                                    style: const TextStyle(color: Colors.white38, fontSize: 12, fontWeight: FontWeight.bold),
                                  ),
                          ),
                          const SizedBox(width: 8),
                          OptimizedImage(
                            imageUrl: track.artwork,
                            width: 44,
                            height: 44,
                            borderRadius: BorderRadius.circular(6),
                          ),
                        ],
                      ),
                      title: Text(
                        track.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: isCurrentlyPlaying ? const Color(0xFF00E5FF) : Colors.white,
                          fontSize: 14,
                          fontWeight: isCurrentlyPlaying ? FontWeight.w900 : FontWeight.w600,
                        ),
                      ),
                      subtitle: Text(
                        '${track.artist} • ${_formatDuration(track.duration)}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: AppTheme.textMuted, fontSize: 11),
                      ),
                      trailing: IconButton(
                        icon: const Icon(Icons.more_vert, color: Colors.white54, size: 20),
                        onPressed: () => _showTrackMenu(track),
                      ),
                      onTap: () {
                        HapticFeedback.lightImpact();
                        widget.player.playTrack(track, filteredTracks);
                      },
                      onLongPress: () {
                        HapticFeedback.mediumImpact();
                        _showTrackMenu(track);
                      },
                    ),
                  );
                },
                childCount: filteredTracks.length,
              ),
            ),

          const SliverToBoxAdapter(child: SizedBox(height: 120)),
        ],
      ),
      bottomNavigationBar: ListenableBuilder(
        listenable: widget.player,
        builder: (context, _) {
          if (widget.player.currentTrack == null) return const SizedBox.shrink();
          return Container(
            color: const Color(0xFF080C14),
            child: SafeArea(
              top: false,
              child: MiniPlayer(
                player: widget.player,
                isLiked: _isLiked,
                onToggleLike: _toggleLike,
              ),
            ),
          );
        },
      ),
    );
  }
}
