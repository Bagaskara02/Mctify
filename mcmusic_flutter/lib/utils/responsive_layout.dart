import 'package:flutter/widgets.dart';

/// Breakpoint & adaptive sizing helpers for phones, iPads (Mini/Air/Pro 11"/12.9"),
/// and Android tablets across both portrait and landscape orientations.
class ResponsiveLayout {
  ResponsiveLayout._();

  static const double tabletBreakpoint = 600;
  static const double wideTabletBreakpoint = 960;
  static const double largeTabletBreakpoint = 1280;

  static bool isTablet(BuildContext context) =>
      MediaQuery.sizeOf(context).width >= tabletBreakpoint;

  static bool isWideTablet(BuildContext context) =>
      MediaQuery.sizeOf(context).width >= wideTabletBreakpoint;

  static bool isLandscape(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    return size.width > size.height;
  }

  static double horizontalPadding(double width) {
    if (width >= wideTabletBreakpoint) return 32;
    if (width >= tabletBreakpoint) return 24;
    return 16;
  }

  static int quickGridColumns(double width) {
    if (width >= wideTabletBreakpoint) return 4;
    if (width >= tabletBreakpoint) return 3;
    return 2;
  }

  static int cardGridColumns(double width) {
    if (width >= 1140) return 5;
    if (width >= 840) return 4;
    if (width >= tabletBreakpoint) return 3;
    return 2;
  }

  static int genreGridColumns(double width) {
    if (width >= 900) return 4;
    if (width >= tabletBreakpoint) return 3;
    return 2;
  }

  static double maxContentWidth(double width) {
    if (width >= largeTabletBreakpoint) return 1240;
    return double.infinity;
  }

  /// Whether FullscreenPlayer should render side-by-side artwork + controls.
  static bool useSideBySidePlayer(Size size) {
    return size.width >= 720 &&
        (size.width > size.height || size.width >= wideTabletBreakpoint);
  }
}
