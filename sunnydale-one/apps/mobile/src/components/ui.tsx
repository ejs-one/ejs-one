import type { PropsWithChildren, ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f1f5f9' },
  scroll: { padding: 16, gap: 12 },
  // On a tablet the column stops growing and centres, so a card is a readable
  // block instead of a 12cm-wide band of text with two words on it.
  scrollWide: { maxWidth: 640, alignSelf: 'center', width: '100%' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 0,
    padding: 14,
    borderWidth: 1,
    borderColor: '#c8d3df',
    gap: 8,
  },
  heading: { fontSize: 22, fontWeight: '700', color: '#0f1729' },
  sectionTitle: { fontSize: 15, fontWeight: '600', color: '#0f1729' },
  body: { fontSize: 14, color: '#334155', lineHeight: 20 },
  meta: { fontSize: 12, color: '#94a3b8' },
  empty: { fontSize: 13, color: '#94a3b8', fontStyle: 'italic', paddingVertical: 8 },
  error: {
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
    borderWidth: 1,
    borderRadius: 0,
    padding: 10,
    color: '#db2424',
    fontSize: 13,
  },
  noteGood: {
    backgroundColor: '#e6f7ee',
    borderColor: '#a9dfc0',
    borderWidth: 1,
    borderRadius: 0,
    padding: 10,
    color: '#166534',
    fontSize: 13,
    lineHeight: 19,
  },
  noteWarn: {
    backgroundColor: '#fef3e2',
    borderColor: '#fcd9a8',
    borderWidth: 1,
    borderRadius: 0,
    padding: 10,
    color: '#9a5b00',
    fontSize: 13,
    lineHeight: 19,
  },
  label: { fontSize: 13, fontWeight: '500', color: '#475569', marginBottom: 4 },
  input: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#c8d3df',
    borderRadius: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0f1729',
  },
  inputMultiline: { minHeight: 84, textAlignVertical: 'top' },
  btn: {
    borderRadius: 0,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: '#36404f' },
  btnSecondary: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#c8d3df' },
  btnDanger: { backgroundColor: '#db2424' },
  btnDisabled: { opacity: 0.5 },
  btnLabel: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  btnLabelSecondary: { fontSize: 14, fontWeight: '600', color: '#334155' },
  btnLabelDanger: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#e2e8f0',
  },
  chipActive: { backgroundColor: '#36404f' },
  chipLabel: { fontSize: 13, color: '#334155', textTransform: 'capitalize' },
  chipLabelActive: { fontSize: 13, color: '#ffffff', fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  link: { fontSize: 14, fontWeight: '600', color: '#36404f' },
  inline: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
});

/**
 * Page container: padded vertical scroll view on the app background.
 *
 * Android draws edge-to-edge here (both system bars are transparent overlays),
 * so the scroll content must pad itself by the measured insets — the header
 * already absorbs the top inset on screens that have one, but nothing was
 * absorbing the bottom navigation bar, which is why the last card sat under the
 * gesture pill. `paddingBottom` is the inset plus a little breathing room.
 */
export function Screen({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 700;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 16 },
          wide && styles.scrollWide,
        ]}
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function Body({ children }: { children: ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

export function Meta({ children }: { children: ReactNode }) {
  return <Text style={styles.meta}>{children}</Text>;
}

export function Empty({ message }: { message: string }) {
  return <Text style={styles.empty}>{message}</Text>;
}

export function ErrorNote({ message }: { message: string }) {
  return <Text style={styles.error}>{message}</Text>;
}

/**
 * Confirmation or caution note: green when something completed, amber while
 * something is still waiting on a human. The twin of ErrorNote, for messages
 * that are not failures.
 */
export function Note({ tone, message }: { tone: 'good' | 'warn'; message: string }) {
  return <Text style={tone === 'good' ? styles.noteGood : styles.noteWarn}>{message}</Text>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput style={styles.input} placeholderTextColor="#94a3b8" {...props} />;
}

export function TextArea(props: TextInputProps) {
  return (
    <TextInput
      style={[styles.input, styles.inputMultiline]}
      multiline
      placeholderTextColor="#94a3b8"
      {...props}
    />
  );
}

export function Btn({
  label,
  onPress,
  disabled,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
}) {
  const bg =
    variant === 'primary' ? styles.btnPrimary : variant === 'danger' ? styles.btnDanger : styles.btnSecondary;
  const labelStyle =
    variant === 'primary'
      ? styles.btnLabel
      : variant === 'danger'
        ? styles.btnLabelDanger
        : styles.btnLabelSecondary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.btn, bg, disabled && styles.btnDisabled, pressed && { opacity: 0.8 }]}
    >
      <Text style={labelStyle}>{label}</Text>
    </Pressable>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

/** Chip-based selector (React Native has no native <select>). */
export function SelectChips({
  label,
  value,
  onChange,
  options,
  allowClear,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  allowClear?: string;
}) {
  return (
    <View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.chips}>
        {allowClear ? (
          <Pressable
            onPress={() => onChange('')}
            style={[styles.chip, value === '' && styles.chipActive]}
          >
            <Text style={value === '' ? styles.chipLabelActive : styles.chipLabel}>{allowClear}</Text>
          </Pressable>
        ) : null}
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => onChange(opt.value)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={active ? styles.chipLabelActive : styles.chipLabel}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Multi-select chips. An empty selection means "whole school". */
export function MultiSelectChips({
  label,
  value,
  onChange,
  options,
  clearLabel,
}: {
  label?: string;
  value: string[];
  onChange: (v: string[]) => void;
  options: SelectOption[];
  clearLabel?: string;
}) {
  const toggle = (v: string) =>
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.chips}>
        {clearLabel ? (
          <Pressable
            onPress={() => onChange([])}
            style={[styles.chip, value.length === 0 && styles.chipActive]}
          >
            <Text style={value.length === 0 ? styles.chipLabelActive : styles.chipLabel}>
              {clearLabel}
            </Text>
          </Pressable>
        ) : null}
        {options.map((opt) => {
          const active = value.includes(opt.value);
          return (
            <Pressable
              key={opt.value}
              onPress={() => toggle(opt.value)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={active ? styles.chipLabelActive : styles.chipLabel}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function LinkLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.link}>{children}</Text>;
}

/** Small rounded status badge. */
export function Pill({ tone, label }: { tone: { bg: string; fg: string }; label: string }) {
  return (
    <View style={{ backgroundColor: tone.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ color: tone.fg, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' }}>{label}</Text>
    </View>
  );
}

export { styles as uiStyles };
