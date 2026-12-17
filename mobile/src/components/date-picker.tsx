import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Sheet } from "@/components/sheet";
import { addDays, fromIso, startOfWeek, toIso, todayIso } from "@/lib/dates";
import { colors, fonts } from "@/lib/theme";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** A month calendar in a bottom sheet. Weeks start on Monday, as on the web. */
export function DatePicker({
  title,
  current,
  onPick,
  onClose,
}: {
  title: string;
  current: string | null;
  onPick: (iso: string | null) => void;
  onClose: () => void;
}) {
  const today = todayIso();
  const [month, setMonth] = useState(() => (current ?? today).slice(0, 7) + "-01");
  const first = fromIso(month);
  const gridStart = startOfWeek(month);
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(gridStart, w * 7 + d)));
  // Drop a trailing week that's entirely next month.
  const shown = weeks.filter((week, i) => i < 5 || week[0].slice(0, 7) === month.slice(0, 7));

  const shift = (n: number) => setMonth(toIso(new Date(first.getFullYear(), first.getMonth() + n, 1)));

  return (
    <Sheet title={title} onClose={onClose}>
      <View style={styles.header}>
        <Pressable onPress={() => shift(-1)} accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={10} style={styles.nav}>
          <Feather name="chevron-left" size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.month} accessibilityRole="header">
          {MONTHS[first.getMonth()]} {first.getFullYear()}
        </Text>
        <Pressable onPress={() => shift(1)} accessibilityRole="button" accessibilityLabel="Next month" hitSlop={10} style={styles.nav}>
          <Feather name="chevron-right" size={22} color={colors.ink} />
        </Pressable>
      </View>

      <View style={styles.week}>
        {DAYS.map((d, i) => (
          <Text key={i} style={styles.dayName}>
            {d}
          </Text>
        ))}
      </View>
      {shown.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((iso) => {
            const inMonth = iso.slice(0, 7) === month.slice(0, 7);
            const selected = iso === current;
            const isToday = iso === today;
            return (
              <Pressable
                key={iso}
                onPress={() => onPick(iso)}
                accessibilityRole="button"
                accessibilityLabel={fromIso(iso).toDateString()}
                accessibilityState={{ selected }}
                style={styles.cell}
              >
                <View style={[styles.day, isToday && styles.today, selected && styles.selected]}>
                  <Text style={[styles.dayText, !inMonth && styles.outside, selected && styles.selectedText]}>
                    {fromIso(iso).getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}

      <View style={styles.footer}>
        <Pressable onPress={() => onPick(today)} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>Today</Text>
        </Pressable>
        {current && (
          <Pressable onPress={() => onPick(null)} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.link, { color: colors.grey }]}>Clear</Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, marginBottom: 6 },
  nav: { padding: 6 },
  month: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.ink },
  week: { flexDirection: "row" },
  dayName: { flex: 1, textAlign: "center", fontFamily: fonts.sansMedium, fontSize: 12, color: colors.grey, paddingVertical: 6 },
  cell: { flex: 1, alignItems: "center", paddingVertical: 3 },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  today: { borderWidth: 1, borderColor: colors.ochre },
  selected: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayText: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink },
  outside: { color: colors.soft },
  selectedText: { color: "#ffffff", fontFamily: fonts.sansSemiBold },
  footer: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8, paddingTop: 12 },
  link: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.link },
});
