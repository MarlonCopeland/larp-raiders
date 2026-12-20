/** Settings-style row: icon, label, helper text and a themed switch, inside a chamfered panel. */
import { StyleProp, StyleSheet, Switch, Text, View, ViewStyle } from 'react-native';
import { playSound } from '../../fx/sound';
import { FONT, SPACE, T } from '../theme';
import { ChamferPanel } from './ChamferPanel';
import { alpha } from './color';

export function ToggleRow({
  label,
  sub,
  icon,
  value,
  onChange,
  disabled,
  color = T.amber,
  style,
  bare,
}: {
  label: string;
  sub?: string;
  icon?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  color?: string;
  style?: StyleProp<ViewStyle>;
  /** No panel around it (for use inside another card). */
  bare?: boolean;
}) {
  const row = (
    <View style={[styles.row, { opacity: disabled ? 0.5 : 1 }]}>
      {icon ? <Text style={styles.icon}>{icon}</Text> : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={(v) => {
          playSound('tap', 0.5, 60);
          onChange(v);
        }}
        trackColor={{ true: alpha(color, 0.7), false: T.line }}
        thumbColor={value ? color : '#C9D6E6'}
        ios_backgroundColor={T.line}
        accessibilityLabel={label}
      />
    </View>
  );
  if (bare) return <View style={[{ paddingVertical: SPACE.sm }, style]}>{row}</View>;
  return (
    <ChamferPanel edge={value ? alpha(color, 0.6) : T.line} cut={10} padding={SPACE.md} style={[{ marginVertical: 5 }, style]}>
      {row}
    </ChamferPanel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  icon: { fontSize: 22 },
  label: { fontFamily: FONT.uiBold, fontSize: 17, color: T.text },
  sub: { fontFamily: FONT.uiMed, fontSize: 14, color: T.dim, marginTop: 1, lineHeight: 17 },
});
