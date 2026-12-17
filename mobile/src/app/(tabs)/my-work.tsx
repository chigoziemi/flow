import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusPicker, StatusPill } from "@/components/status-picker";
import { formatDate, todayIso } from "@/lib/dates";
import { BUCKETS, bucketOf, dueOf, loadMyWork, statusOf, type BucketId, type MyWork } from "@/lib/my-work";
import { supabase } from "@/lib/supabase";
import { colors, fonts, labelColor } from "@/lib/theme";
import type { Item } from "@/lib/types";

export default function MyWorkScreen() {
  const [work, setWork] = useState<MyWork | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [picking, setPicking] = useState<Item | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      setWork(await loadMyWork());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your work.");
    }
  }, []);

  // Load on first show and whenever the tab comes back into view.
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

  const today = todayIso();
  const sections = useMemo(() => {
    if (!work) return [];
    const sorted = [...work.items].sort(
      (a, b) => (dueOf(work, a) ?? "9999").localeCompare(dueOf(work, b) ?? "9999") || a.name.localeCompare(b.name),
    );
    const byBucket = new Map<BucketId, Item[]>();
    for (const it of sorted) {
      const k = bucketOf(work, it, today);
      byBucket.set(k, [...(byBucket.get(k) ?? []), it]);
    }
    return BUCKETS.filter((b) => byBucket.has(b.id) && (b.id !== "done" || showDone)).map((b) => ({
      ...b,
      data: byBucket.get(b.id)!,
    }));
  }, [work, showDone, today]);

  const doneCount = work ? work.items.filter((it) => bucketOf(work, it, today) === "done").length : 0;
  const openCount = (work?.items.length ?? 0) - doneCount;

  async function setStatus(item: Item, labelId: string | null) {
    if (!work) return;
    const column = work.status.get(item.board_id);
    if (!column) return;
    const before = item.data;
    const data = { ...item.data };
    if (labelId === null) delete data[column.id];
    else data[column.id] = labelId;
    const patch = (d: Item["data"]) =>
      setWork((w) => (w ? { ...w, items: w.items.map((x) => (x.id === item.id ? { ...x, data: d } : x)) } : w));
    patch(data);
    const { error } = await supabase.rpc("set_item_value", { p_item_id: item.id, p_column_id: column.id, p_value: labelId });
    if (error) {
      patch(before);
      flash(`Couldn't save: ${error.message}`);
      return;
    }
    // Without edit access the update quietly changes nothing, so check what was stored.
    const { data: saved } = await supabase.from("items").select("data").eq("id", item.id).maybeSingle();
    const stored = (saved?.data as Item["data"] | undefined)?.[column.id] ?? null;
    if (stored !== labelId) {
      patch(before);
      flash("You can only view this board, so the status wasn't changed.");
    }
  }

  const pickingColumn = picking && work ? work.status.get(picking.board_id) : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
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
            <Text style={styles.title}>My work</Text>
            <Text style={styles.subtitle}>
              {work ? `${openCount} open ${openCount === 1 ? "item" : "items"} assigned to you` : "Everything assigned to you"}
            </Text>
            {error && <Text style={styles.error}>{error}</Text>}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            {"tone" in section && section.tone && <View style={[styles.dot, { backgroundColor: labelColor(section.tone) }]} />}
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.sectionCount}>{section.data.length}</Text>
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const board = work?.boards.get(item.board_id);
          const due = work ? dueOf(work, item) : null;
          const late = due !== null && due < today && section.id !== "done";
          const hasStatus = Boolean(work?.status.get(item.board_id));
          return (
            <View style={[styles.row, index === 0 && styles.rowFirst, index === section.data.length - 1 && styles.rowLast]}>
              <Pressable
                onPress={() => router.push({ pathname: "/board/[id]", params: { id: item.board_id } })}
                accessibilityRole="link"
                accessibilityHint={board ? `Opens ${board.name}` : undefined}
                style={({ pressed }) => [{ flex: 1, gap: 3 }, pressed && { opacity: 0.6 }]}
              >
                <Text style={[styles.itemName, section.id === "done" && styles.doneName]} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {board ? `${board.name} · ${board.workspaceName}` : ""}
                  {due ? (
                    <Text style={late ? styles.late : undefined}>{`  ·  ${formatDate(due)}`}</Text>
                  ) : null}
                </Text>
              </Pressable>
              {hasStatus && <StatusPill label={work ? statusOf(work, item) : undefined} onPress={() => setPicking(item)} />}
            </View>
          );
        }}
        ListEmptyComponent={
          work ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Nothing assigned to you</Text>
              <Text style={styles.emptyText}>When someone puts you in a People column, the item shows up here.</Text>
            </View>
          ) : error ? undefined : (
            <ActivityIndicator style={{ marginTop: 48 }} color={colors.grey} />
          )
        }
        ListFooterComponent={
          doneCount > 0 ? (
            <Pressable onPress={() => setShowDone((s) => !s)} accessibilityRole="button" style={styles.toggleDone}>
              <Text style={styles.toggleDoneText}>{showDone ? "Hide done" : `Show ${doneCount} done`}</Text>
            </Pressable>
          ) : undefined
        }
      />

      {notice && (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{notice}</Text>
        </View>
      )}

      {picking && pickingColumn && (
        <StatusPicker
          title={picking.name}
          labels={pickingColumn.settings.labels ?? []}
          current={(picking.data[pickingColumn.id] as string | undefined) ?? null}
          onClose={() => setPicking(null)}
          onPick={(id) => {
            const item = picking;
            setPicking(null);
            void setStatus(item, id);
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  header: { paddingTop: 16, paddingBottom: 8, gap: 4 },
  title: { fontFamily: fonts.serif, fontSize: 34, color: colors.ink },
  subtitle: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey },
  error: { fontFamily: fonts.sans, fontSize: 14, color: colors.oxblood, marginTop: 8 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 24, marginBottom: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sectionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.ink, textTransform: "uppercase", letterSpacing: 0.6 },
  sectionCount: { fontFamily: fonts.sans, fontSize: 13, color: colors.grey },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.paper,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderColor: colors.line,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: 10, borderTopRightRadius: 10 },
  rowLast: { borderBottomLeftRadius: 10, borderBottomRightRadius: 10 },
  itemName: { fontFamily: fonts.sansMedium, fontSize: 16, color: colors.ink },
  doneName: { color: colors.grey },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.grey },
  late: { color: colors.oxblood, fontFamily: fonts.sansMedium },
  empty: { marginTop: 48, alignItems: "center", gap: 6, paddingHorizontal: 24 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 22, color: colors.ink },
  emptyText: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey, textAlign: "center" },
  toggleDone: { alignSelf: "center", marginTop: 24, paddingVertical: 8, paddingHorizontal: 14 },
  toggleDoneText: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.link },
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: colors.black,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toastText: { fontFamily: fonts.sans, fontSize: 15, color: colors.cream },
});
