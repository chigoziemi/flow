import { Feather } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Sheet, sheetStyles } from "@/components/sheet";
import { colors, fonts, labelColor, onLabel } from "@/lib/theme";
import type { StatusLabel } from "@/lib/types";

/** A coloured status label, as on the web. */
export function StatusPill({ label, onPress }: { label: StatusLabel | undefined; onPress?: () => void }) {
  const text = label?.text || "Not set";
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={onPress ? `Status: ${text}. Change status` : `Status: ${text}`}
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
  return (
    <Sheet title={title} onClose={onClose}>
      <ScrollView style={{ maxHeight: 420 }}>
        {labels.map((l) => (
          <Pressable
            key={l.id}
            onPress={() => onPick(l.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: l.id === current }}
            style={({ pressed }) => [sheetStyles.option, pressed && sheetStyles.optionPressed]}
          >
            <View style={[styles.swatch, { backgroundColor: labelColor(l.color) }]} />
            <Text style={sheetStyles.optionText}>{l.text || "(no name)"}</Text>
            {l.id === current && <Feather name="check" size={18} color={colors.ink} />}
          </Pressable>
        ))}
        {current && (
          <Pressable
            onPress={() => onPick(null)}
            accessibilityRole="button"
            style={({ pressed }) => [sheetStyles.option, pressed && sheetStyles.optionPressed]}
          >
            <View style={[styles.swatch, { backgroundColor: colors.line }]} />
            <Text style={[sheetStyles.optionText, { color: colors.grey }]}>Clear</Text>
          </Pressable>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 6, paddingHorizontal: 10, paddingVertical: 5, maxWidth: 130, minWidth: 74, alignItems: "center" },
  pillText: { fontFamily: fonts.sansMedium, fontSize: 13 },
  swatch: { width: 18, height: 18, borderRadius: 4 },
});
