import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Avatar } from "@/components/avatar";
import { Sheet, sheetStyles } from "@/components/sheet";
import type { Person } from "@/lib/boards";
import { colors, fonts } from "@/lib/theme";

/** Overlapping avatars for a People cell. */
export function PeopleStack({ people, onPress }: { people: Person[]; onPress?: () => void }) {
  const shown = people.slice(0, 3);
  const names = people.map((p) => p.full_name || p.email).join(", ");
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={people.length ? `People: ${names}${onPress ? ". Change people" : ""}` : onPress ? "Add people" : "No one"}
      hitSlop={6}
      style={({ pressed }) => [styles.stack, pressed && { opacity: 0.7 }]}
    >
      {shown.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="user-plus" size={14} color={colors.soft} />
        </View>
      ) : (
        shown.map((p, i) => (
          <View key={p.id} style={[styles.ring, i > 0 && { marginLeft: -8 }]}>
            <Avatar person={p} size={24} />
          </View>
        ))
      )}
      {people.length > 3 && <Text style={styles.more}>+{people.length - 3}</Text>}
    </Pressable>
  );
}

/** Choose who's on an item. Saves when Done is tapped. */
export function PeoplePicker({
  title,
  people,
  current,
  onDone,
  onClose,
}: {
  title: string;
  people: Person[];
  current: string[];
  onDone: (ids: string[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(current);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const sorted = [...people].sort((a, b) => (a.full_name || a.email || "").localeCompare(b.full_name || b.email || ""));
  return (
    <Sheet title={title} onClose={onClose} action={{ label: "Done", onPress: () => onDone(picked) }}>
      <ScrollView style={{ maxHeight: 440 }}>
        {sorted.map((p) => {
          const on = picked.includes(p.id);
          return (
            <Pressable
              key={p.id}
              onPress={() => toggle(p.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => [sheetStyles.option, pressed && sheetStyles.optionPressed]}
            >
              <Avatar person={p} size={30} />
              <View style={{ flex: 1 }}>
                <Text style={sheetStyles.optionText} numberOfLines={1}>
                  {p.full_name || p.email}
                </Text>
                {p.full_name && p.email ? (
                  <Text style={styles.email} numberOfLines={1}>
                    {p.email}
                  </Text>
                ) : null}
              </View>
              <View style={[styles.box, on && styles.boxOn]}>{on && <Feather name="check" size={14} color="#ffffff" />}</View>
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { flexDirection: "row", alignItems: "center", minHeight: 28 },
  ring: { borderRadius: 14, borderWidth: 2, borderColor: colors.paper },
  empty: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  more: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.grey, marginLeft: 4 },
  email: { fontFamily: fonts.sans, fontSize: 13, color: colors.grey },
  box: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.ink, borderColor: colors.ink },
});
