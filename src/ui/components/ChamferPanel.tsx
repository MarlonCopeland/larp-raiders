/**
 * ChamferPanel: a panel with cut ("chamfered") corners and thin holo edges, built from plain
 * Views (no SVG). The fill is three stacked strips plus a border-trick triangle per cut corner;
 * the edge is four straight lines plus a rotated line across each cut.
 */
import { ReactNode, memo } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { CHAMFER, SPACE, T } from '../theme';

export type CornerSet = { tl?: boolean; tr?: boolean; bl?: boolean; br?: boolean };
export type CornerPreset = 'all' | 'diag' | 'top' | 'bottom' | 'none';

export function resolveCorners(c: CornerPreset | CornerSet | undefined): Required<CornerSet> {
  if (!c || c === 'diag') return { tl: true, tr: false, bl: false, br: true };
  if (c === 'all') return { tl: true, tr: true, bl: true, br: true };
  if (c === 'top') return { tl: true, tr: true, bl: false, br: false };
  if (c === 'bottom') return { tl: false, tr: false, bl: true, br: true };
  if (c === 'none') return { tl: false, tr: false, bl: false, br: false };
  return { tl: !!c.tl, tr: !!c.tr, bl: !!c.bl, br: !!c.br };
}

export type ChamferPanelProps = {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Panel fill. Defaults to a translucent panel navy. */
  fill?: string;
  /** Edge line color (null/transparent for none). */
  edge?: string | null;
  edgeWidth?: number;
  /** Size of the cut, in points. */
  cut?: number;
  corners?: CornerPreset | CornerSet;
  /** Soft colored glow along the edge. */
  glow?: boolean;
  /** Inner padding (defaults to SPACE.lg). */
  padding?: number;
  /** Faint highlight band along the top inside edge. */
  sheen?: boolean;
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
};

function ChamferPanelImpl({
  children,
  style,
  fill = 'rgba(18,26,39,0.94)',
  edge = T.edgeDim,
  edgeWidth = 1,
  cut = CHAMFER,
  corners,
  glow,
  padding = SPACE.lg,
  sheen = true,
  pointerEvents,
}: ChamferPanelProps) {
  const k = resolveCorners(corners);
  const c = cut;
  const L = c * Math.SQRT2 + edgeWidth;
  const ew = edgeWidth;
  const showEdge = !!edge && edge !== 'transparent';
  const glowStyle: ViewStyle | undefined = glow && showEdge ? { boxShadow: `0 0 6px ${edge}` } : undefined;
  const line = (s: ViewStyle) => <View style={[{ position: 'absolute', backgroundColor: edge ?? 'transparent' }, glowStyle, s]} />;

  return (
    <View style={[{ padding }, style]} pointerEvents={pointerEvents}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* fill */}
        <View style={{ position: 'absolute', top: 0, height: c, left: k.tl ? c : 0, right: k.tr ? c : 0, backgroundColor: fill }} />
        <View style={{ position: 'absolute', top: c, bottom: c, left: 0, right: 0, backgroundColor: fill }} />
        <View style={{ position: 'absolute', bottom: 0, height: c, left: k.bl ? c : 0, right: k.br ? c : 0, backgroundColor: fill }} />
        {k.tl && <View style={[tri.base, { top: 0, left: 0, borderBottomWidth: c, borderLeftWidth: c, borderBottomColor: fill }]} />}
        {k.tr && <View style={[tri.base, { top: 0, right: 0, borderBottomWidth: c, borderRightWidth: c, borderBottomColor: fill }]} />}
        {k.bl && <View style={[tri.base, { bottom: 0, left: 0, borderTopWidth: c, borderLeftWidth: c, borderTopColor: fill }]} />}
        {k.br && <View style={[tri.base, { bottom: 0, right: 0, borderTopWidth: c, borderRightWidth: c, borderTopColor: fill }]} />}
        {sheen && (
          <View
            style={{
              position: 'absolute',
              top: ew,
              left: k.tl ? c : ew,
              right: k.tr ? c : ew,
              height: Math.max(10, c),
              backgroundImage: 'linear-gradient(to bottom, rgba(255,255,255,0.07), rgba(255,255,255,0))',
            }}
          />
        )}
        {/* edges */}
        {showEdge && (
          <>
            {line({ top: 0, height: ew, left: k.tl ? c : 0, right: k.tr ? c : 0 })}
            {line({ bottom: 0, height: ew, left: k.bl ? c : 0, right: k.br ? c : 0 })}
            {line({ left: 0, width: ew, top: k.tl ? c : 0, bottom: k.bl ? c : 0 })}
            {line({ right: 0, width: ew, top: k.tr ? c : 0, bottom: k.br ? c : 0 })}
            {k.tl && line({ width: L, height: ew, left: c / 2 - L / 2, top: c / 2 - ew / 2, transform: [{ rotate: '-45deg' }] })}
            {k.tr && line({ width: L, height: ew, right: c / 2 - L / 2, top: c / 2 - ew / 2, transform: [{ rotate: '45deg' }] })}
            {k.bl && line({ width: L, height: ew, left: c / 2 - L / 2, bottom: c / 2 - ew / 2, transform: [{ rotate: '45deg' }] })}
            {k.br && line({ width: L, height: ew, right: c / 2 - L / 2, bottom: c / 2 - ew / 2, transform: [{ rotate: '-45deg' }] })}
          </>
        )}
      </View>
      {children}
    </View>
  );
}

const tri = StyleSheet.create({
  base: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
  },
});

export const ChamferPanel = memo(ChamferPanelImpl);
