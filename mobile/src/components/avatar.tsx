import { StyleSheet, Text, View } from "react-native";
import { fonts, labelColor, onLabel } from "@/lib/theme";

export function initials(name: string | null | undefined, email?: string | null) {
  const parts = (name || email || "?").trim().split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** Initials on the person's colour, as on the web. */
export function Avatar({
  person,
  size = 34,
}: {
  person: { full_name: string | null; email: string | null; avatar_color: string | null } | null | undefined;
  size?: number;
}) {
  const color = person?.avatar_color ?? "sand";
  return (
    <View
      accessible={false}
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: labelColor(color) }]}
    >
      <Text style={[styles.text, { fontSize: size * 0.38, color: onLabel(color) }]}>
        {initials(person?.full_name, person?.email)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center" },
  text: { fontFamily: fonts.sansSemiBold },
});
