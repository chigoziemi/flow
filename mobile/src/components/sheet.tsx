import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts } from "@/lib/theme";

/** A bottom sheet with a title, closed by tapping outside it or the back button. */
export function Sheet({
  title,
  onClose,
  action,
  children,
}: {
  title: string;
  onClose: () => void;
  /** A button on the right of the title, such as Done. */
  action?: { label: string; onPress: () => void };
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {action && (
            <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={10}>
              <Text style={styles.action}>{action.label}</Text>
            </Pressable>
          )}
        </View>
        {children}
      </View>
    </Modal>
  );
}

export const sheetStyles = StyleSheet.create({
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 14, borderRadius: 8 },
  optionPressed: { backgroundColor: colors.wash },
  optionText: { flex: 1, fontFamily: fonts.sans, fontSize: 16, color: colors.ink },
});

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.3)" },
  sheet: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 12 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, marginBottom: 8 },
  title: { flex: 1, fontFamily: fonts.serif, fontSize: 22, color: colors.ink },
  action: { fontFamily: fonts.sansMedium, fontSize: 16, color: colors.link },
});
