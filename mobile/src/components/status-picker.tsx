import { Feather } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, labelColor, onLabel } from "@/lib/theme";
import type { StatusLabel } from "@/lib/types";

/** A coloured status label, as on the web. */
export function StatusPill({ label, onPress }: { label: StatusLabel | undefined; onPress?: () => void }) {
  const text = label?.text || "Not set";
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Status: ${text}. Change status`}
      hitSlop={6}
      style={({ pressed }) => [styles.pill, { backgroundColor: labelColor(label?.color), opacity: pressed ? 0.8 : 1 }]}
    >
      <Text numberOfLines={1} style={[styles.pillText, { color: onLabel(label?.color) }]}>
        {text}
      </Text>
    </Pressable>
  );
}

/** A bottom sheet listing a status column's labels. */
export function StatusPicker({
  title,
  labels,
  current,
  onPick,
  onClose,
}: {
  title: string;
  labels: StatusLabel[];
  current: string | null;
  onPick: (id: string | null) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <ScrollView style={{ maxHeight: 420 }}>
          {labels.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => onPick(l.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: l.id === current }}
              style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.wash }]}
            >
              <View style={[styles.swatch, { backgroundColor: labelColor(l.color) }]} />
              <Text style={styles.optionText}>{l.text || "(no name)"}</Text>
              {l.id === current && <Feather name="check" size={18} color={colors.ink} />}
            </Pressable>
          ))}
          {current && (
            <Pressable
              onPress={() => onPick(null)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.wash }]}
            >
              <View style={[styles.swatch, { backgroundColor: colors.line }]} />
              <Text style={[styles.optionText, { color: colors.grey }]}>Clear</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 6, paddingHorizontal: 10, paddingVertical: 5, maxWidth: 130, minWidth: 74, alignItems: "center" },
  pillText: { fontFamily: fonts.sansMedium, fontSize: 13 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.3)" },
  sheet: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 12 },
  title: { fontFamily: fonts.serif, fontSize: 22, color: colors.ink, paddingHorizontal: 8, marginBottom: 8 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 14, borderRadius: 8 },
  swatch: { width: 18, height: 18, borderRadius: 4 },
  optionText: { flex: 1, fontFamily: fonts.sans, fontSize: 16, color: colors.ink },
});
