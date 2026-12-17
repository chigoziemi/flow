import { Feather } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DatePicker } from "@/components/date-picker";
import { PeoplePicker, PeopleStack } from "@/components/people-picker";
import { StatusPicker, StatusPill } from "@/components/status-picker";
import { useAuth } from "@/lib/auth";
import { dateValue, loadBoard, normalise, personIds, saveValue, type BoardData } from "@/lib/boards";
import { formatDate, todayIso } from "@/lib/dates";
import { colors, fonts, labelColor } from "@/lib/theme";
import { DONE_RE, type Item, type Json } from "@/lib/types";

type Editing = { item: Item; kind: "status" | "person" | "date" } | null;

export default function BoardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [data, setData] = useState<BoardData | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!userId || !id) return;
    try {
      const board = await loadBoard(id, userId);
      setMissing(!board);
      setData(board);
      // Groups start folded the way they're saved on the board; after that it's up to this phone.
      if (board) setCollapsed((c) => c ?? new Set(board.groups.filter((g) => g.collapsed).map((g) => g.id)));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load this board.");
    }
  }, [id, userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function flash(message: string) {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3500);
  }

  const sections = useMemo(() => {
    if (!data) return [];
    return data.groups.map((g) => {
      const items = data.items.filter((i) => i.group_id === g.id);
      return { group: g, count: items.length, data: collapsed?.has(g.id) ? [] : items };
    });
  }, [data, collapsed]);

  /** Shows the change at once, saves it, and puts it back if saving fails. */
  async function setValue(item: Item, columnId: string, value: Json) {
    const patch = (d: Item["data"]) =>
      setData((b) => (b ? { ...b, items: b.items.map((x) => (x.id === item.id ? { ...x, data: d } : x)) } : b));
    const before = item.data;
    const next = { ...item.data };
    const v = normalise(value);
    if (v === null) delete next[columnId];
    else next[columnId] = v;
    patch(next);
    const problem = await saveValue(item.id, columnId, v);
    if (problem) {
      patch(before);
      flash(problem);
    }
  }

  function toggleGroup(groupId: string) {
    setCollapsed((c) => {
      const next = new Set(c);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  const today = todayIso();
  const canEdit = data?.canEdit ?? false;
  const editingItem = editing ? data?.items.find((i) => i.id === editing.item.id) : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          style={styles.back}
        >
          <Feather name="chevron-left" size={26} color={colors.ink} />
        </Pressable>
        <Text style={styles.topBarText} numberOfLines={1}>
          {data?.workspaceName ?? ""}
        </Text>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(it) => it.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.grey}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>{data?.board.name ?? (missing ? "Board not found" : "")}</Text>
            {data?.board.description ? <Text style={styles.description}>{data.board.description}</Text> : null}
            {data && !canEdit && (
              <View style={styles.viewOnly}>
                <Feather name="eye" size={14} color={colors.grey} />
                <Text style={styles.viewOnlyText}>You can view this board but not change it.</Text>
              </View>
            )}
            {missing && <Text style={styles.description}>It may have been deleted, or you no longer have access.</Text>}
            {error && <Text style={styles.error}>{error}</Text>}
          </View>
        }
        renderSectionHeader={({ section }) => {
          const open = !collapsed?.has(section.group.id);
          return (
            <Pressable
              onPress={() => toggleGroup(section.group.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${section.group.title}, ${section.count} ${section.count === 1 ? "item" : "items"}`}
              style={styles.sectionHeader}
            >
              <Feather name={open ? "chevron-down" : "chevron-right"} size={18} color={labelColor(section.group.color)} />
              <Text style={[styles.sectionTitle, { color: labelColor(section.group.color) }]} numberOfLines={1}>
                {section.group.title}
              </Text>
              <Text style={styles.sectionCount}>{section.count}</Text>
            </Pressable>
          );
        }}
        renderSectionFooter={({ section }) =>
          open(section) && section.count === 0 ? <Text style={styles.noItems}>No items in this group.</Text> : null
        }
        renderItem={({ item, index, section }) => {
          if (!data) return null;
          const label = data.status?.settings.labels?.find((l) => l.id === item.data[data.status!.id]);
          const done = Boolean(label && DONE_RE.test(label.text));
          const ids = data.person ? personIds(item.data[data.person.id]) : [];
          const assigned = ids.flatMap((pid) => data.people.filter((p) => p.id === pid));
          const date = data.date ? dateValue(data.date, item.data[data.date.id]) : null;
          const late = date !== null && date.to < today && !done;
          const editableDate = canEdit && data.date?.type === "date";
          const subitems = data.subitemCount.get(item.id) ?? 0;
          return (
            <View
              style={[
                styles.row,
                { borderLeftColor: labelColor(section.group.color) },
                index === 0 && styles.rowFirst,
                index === section.data.length - 1 && styles.rowLast,
              ]}
            >
              <Pressable
                onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
                accessibilityRole="link"
                accessibilityHint="Opens the item and its updates"
                hitSlop={4}
                style={({ pressed }) => [styles.nameRow, pressed && { opacity: 0.6 }]}
              >
                <Text style={[styles.itemName, done && styles.doneName]} numberOfLines={3}>
                  {item.name}
                </Text>
                <Feather name="chevron-right" size={18} color={colors.soft} />
              </Pressable>
              {subitems > 0 && (
                <Text style={styles.meta}>
                  {subitems} {subitems === 1 ? "subitem" : "subitems"}
                </Text>
              )}
              {(data.status || data.person || data.date) && (
                <View style={styles.cells}>
                  {data.status && (
                    <StatusPill label={label} onPress={canEdit ? () => setEditing({ item, kind: "status" }) : undefined} />
                  )}
                  {data.person && (
                    <PeopleStack people={assigned} onPress={canEdit ? () => setEditing({ item, kind: "person" }) : undefined} />
                  )}
                  {data.date && (
                    <Pressable
                      onPress={editableDate ? () => setEditing({ item, kind: "date" }) : undefined}
                      disabled={!editableDate}
                      accessibilityRole={editableDate ? "button" : "text"}
                      accessibilityLabel={`${data.date.title}: ${date ? formatDate(date.to) : "no date"}${editableDate ? ". Change date" : ""}`}
                      hitSlop={6}
                      style={({ pressed }) => [styles.dateChip, pressed && { opacity: 0.7 }]}
                    >
                      <Feather name="calendar" size={13} color={late ? colors.oxblood : colors.grey} />
                      <Text style={[styles.dateText, late && styles.late, !date && { color: colors.soft }]}>
                        {date ? (date.from && date.from !== date.to ? `${formatDate(date.from)} – ${formatDate(date.to)}` : formatDate(date.to)) : "No date"}
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          !data && !error && !missing ? <ActivityIndicator style={{ marginTop: 48 }} color={colors.grey} /> : undefined
        }
      />

      {notice && (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{notice}</Text>
        </View>
      )}

      {editing?.kind === "status" && editingItem && data?.status && (
        <StatusPicker
          title={editingItem.name}
          labels={data.status.settings.labels ?? []}
          current={(editingItem.data[data.status.id] as string | undefined) ?? null}
          onClose={() => setEditing(null)}
          onPick={(labelId) => {
            setEditing(null);
            void setValue(editingItem, data.status!.id, labelId);
          }}
        />
      )}
      {editing?.kind === "person" && editingItem && data?.person && (
        <PeoplePicker
          title={editingItem.name}
          people={data.people}
          current={personIds(editingItem.data[data.person.id])}
          onClose={() => setEditing(null)}
          onDone={(ids) => {
            setEditing(null);
            void setValue(editingItem, data.person!.id, ids);
          }}
        />
      )}
      {editing?.kind === "date" && editingItem && data?.date && (
        <DatePicker
          title={editingItem.name}
          current={dateValue(data.date, editingItem.data[data.date.id])?.to ?? null}
          onClose={() => setEditing(null)}
          onPick={(iso) => {
            setEditing(null);
            void setValue(editingItem, data.date!.id, iso);
          }}
        />
      )}
    </SafeAreaView>
  );

  function open(section: { group: { id: string } }) {
    return !collapsed?.has(section.group.id);
  }
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  topBar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingTop: 4, minHeight: 44 },
  back: { padding: 6 },
  topBarText: { flex: 1, fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  header: { paddingBottom: 4, gap: 6 },
  title: { fontFamily: fonts.serif, fontSize: 32, color: colors.ink },
  description: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey, lineHeight: 21 },
  viewOnly: { flexDirection: "row", alignItems: "center", gap: 6 },
  viewOnlyText: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  error: { fontFamily: fonts.sans, fontSize: 14, color: colors.oxblood },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 22, marginBottom: 8, minHeight: 32 },
  sectionTitle: { flexShrink: 1, fontFamily: fonts.sansSemiBold, fontSize: 16 },
  sectionCount: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  noItems: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey, paddingLeft: 24 },
  row: {
    gap: 8,
    backgroundColor: colors.paper,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderColor: colors.line,
    borderLeftWidth: 4,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: 8, borderTopRightRadius: 10 },
  rowLast: { borderBottomLeftRadius: 8, borderBottomRightRadius: 10 },
  nameRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  itemName: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 16, color: colors.ink, lineHeight: 22 },
  doneName: { color: colors.grey },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.grey, marginTop: -4 },
  cells: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12 },
  dateChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 4 },
  dateText: { fontFamily: fonts.sans, fontSize: 14, color: colors.ink },
  late: { color: colors.oxblood, fontFamily: fonts.sansMedium },
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 24,
    backgroundColor: colors.black,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toastText: { fontFamily: fonts.sans, fontSize: 15, color: colors.cream },
});
