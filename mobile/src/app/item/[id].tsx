import { Feather } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { Composer } from "@/components/composer";
import { DatePicker } from "@/components/date-picker";
import { PeoplePicker, PeopleStack } from "@/components/people-picker";
import { StatusPicker, StatusPill } from "@/components/status-picker";
import { useAuth } from "@/lib/auth";
import { dateValue, normalise, personIds, saveValue } from "@/lib/boards";
import { formatDate, todayIso } from "@/lib/dates";
import { loadItem, loadUpdate, loadUpdates, type ItemDetail, type Update } from "@/lib/items";
import { parts } from "@/lib/mentions";
import { timeAgo } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import { colors, fonts, labelColor } from "@/lib/theme";
import { DONE_RE, type Column, type Json } from "@/lib/types";

type Editing = { column: Column; kind: "status" | "person" | "date" } | null;

const byNewest = (a: Update, b: Update) => b.created_at.localeCompare(a.created_at);

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [updates, setUpdates] = useState<Update[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [editingUpdate, setEditingUpdate] = useState<Update | null>(null);
  const [posting, setPosting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3500);
  }, []);

  const upsert = useCallback((u: Update) => {
    setUpdates((list) => [u, ...(list ?? []).filter((x) => x.id !== u.id)].sort(byNewest));
  }, []);

  const loadAll = useCallback(async () => {
    if (!userId || !id) return;
    try {
      const [d, u] = await Promise.all([loadItem(id, userId), loadUpdates(id)]);
      setDetail(d);
      setMissing(!d);
      setUpdates(u);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load this item.");
    }
  }, [id, userId]);

  // Load, then follow new, edited and deleted updates, and changes to the item, live.
  useEffect(() => {
    if (!userId || !id) return;
    let cancelled = false;
    Promise.all([loadItem(id, userId), loadUpdates(id)]).then(
      ([d, u]) => {
        if (cancelled) return;
        setDetail(d);
        setMissing(!d);
        setUpdates(u);
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load this item.");
      },
    );
    const refetch = async (updateId: string) => {
      const u = await loadUpdate(updateId);
      if (u && !cancelled) upsert(u);
    };
    const channel = supabase
      .channel(`item:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "item_updates", filter: `item_id=eq.${id}` }, (p) => {
        void refetch((p.new as { id: string }).id);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "item_updates", filter: `item_id=eq.${id}` }, (p) => {
        void refetch((p.new as { id: string }).id);
      })
      // Deletes can't be filtered by item, so check the id.
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "item_updates" }, (p) => {
        const gone = (p.old as { id?: string }).id;
        setUpdates((list) => list?.filter((x) => x.id !== gone) ?? list);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "items", filter: `id=eq.${id}` }, (p) => {
        const row = p.new as { name: string; data: ItemDetail["item"]["data"]; deleted_at?: string | null };
        if (row.deleted_at) setMissing(true);
        setDetail((d) => (d ? { ...d, item: { ...d.item, name: row.name, data: row.data } } : d));
      })
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [id, userId, upsert]);

  async function setValue(column: Column, value: Json) {
    if (!detail) return;
    const before = detail.item.data;
    const next = { ...before };
    const v = normalise(value);
    if (v === null) delete next[column.id];
    else next[column.id] = v;
    const patch = (data: typeof before) => setDetail((d) => (d ? { ...d, item: { ...d.item, data } } : d));
    patch(next);
    const problem = await saveValue(detail.item.id, column.id, v);
    if (problem) {
      patch(before);
      flash(problem);
    }
  }

  async function post(body: string): Promise<boolean> {
    if (!detail) return false;
    setPosting(true);
    const optimistic: Update = {
      id: Crypto.randomUUID(),
      item_id: detail.item.id,
      board_id: detail.item.board_id,
      author_id: detail.me.id,
      body,
      created_at: new Date().toISOString(),
      edited_at: null,
      author: detail.me,
    };
    upsert(optimistic);
    const { error } = await supabase
      .from("item_updates")
      .insert({ id: optimistic.id, item_id: optimistic.item_id, board_id: optimistic.board_id, body });
    setPosting(false);
    if (error) {
      setUpdates((list) => list?.filter((x) => x.id !== optimistic.id) ?? list);
      flash(`Couldn't post: ${error.message}`);
      return false;
    }
    return true;
  }

  async function saveEdit(u: Update, body: string): Promise<boolean> {
    setEditingUpdate(null);
    if (body === u.body) return true;
    const edited_at = new Date().toISOString();
    upsert({ ...u, body, edited_at });
    const { error } = await supabase.from("item_updates").update({ body, edited_at }).eq("id", u.id);
    if (error) {
      upsert(u);
      flash(`Couldn't save: ${error.message}`);
      return false;
    }
    return true;
  }

  function remove(u: Update) {
    Alert.alert("Delete this update?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setUpdates((list) => list?.filter((x) => x.id !== u.id) ?? list);
          const { error } = await supabase.from("item_updates").delete().eq("id", u.id);
          if (error) {
            upsert(u);
            flash(`Couldn't delete: ${error.message}`);
          }
        },
      },
    ]);
  }

  function options(u: Update, mine: boolean, canDelete: boolean) {
    Alert.alert("Update", undefined, [
      ...(mine ? [{ text: "Edit", onPress: () => setEditingUpdate(u) }] : []),
      ...(canDelete ? [{ text: "Delete", style: "destructive" as const, onPress: () => remove(u) }] : []),
      { text: "Cancel", style: "cancel" as const },
    ]);
  }

  const item = detail?.item;
  const canEdit = detail?.canEdit ?? false;
  const editingColumn = editing?.column;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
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
          {detail && (
            <Pressable
              onPress={() => router.push({ pathname: "/board/[id]", params: { id: detail.board.id } })}
              accessibilityRole="link"
              hitSlop={6}
              style={{ flex: 1 }}
            >
              <Text style={styles.topBarText} numberOfLines={1}>
                {detail.board.name}
                {detail.group ? `  ·  ${detail.group.title}` : ""}
              </Text>
            </Pressable>
          )}
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.grey}
              onRefresh={async () => {
                setRefreshing(true);
                await loadAll();
                setRefreshing(false);
              }}
            />
          }
        >
          {!detail && !error && !missing && <ActivityIndicator style={{ marginTop: 48 }} color={colors.grey} />}
          {missing && (
            <View style={{ gap: 6 }}>
              <Text style={styles.title}>Item not found</Text>
              <Text style={styles.muted}>It may have been deleted, or you no longer have access to its board.</Text>
            </View>
          )}
          {error && <Text style={styles.error}>{error}</Text>}

          {detail && item && !missing && (
            <>
              {detail.parentName && (
                <Pressable
                  onPress={() => item.parent_id && router.push({ pathname: "/item/[id]", params: { id: item.parent_id } })}
                  accessibilityRole="link"
                >
                  <Text style={styles.parent} numberOfLines={1}>
                    Subitem of {detail.parentName}
                  </Text>
                </Pressable>
              )}
              <View style={[styles.titleRow, { borderLeftColor: labelColor(detail.group?.color) }]}>
                <Text style={styles.title} accessibilityRole="header">
                  {item.name}
                </Text>
              </View>

              <Fields detail={detail} onEdit={(column, kind) => setEditing({ column, kind })} onSet={setValue} />

              <View style={styles.updatesHeader}>
                <Text style={styles.sectionTitle}>Updates</Text>
                {updates && updates.length > 0 && <Text style={styles.count}>{updates.length}</Text>}
              </View>

              {updates === null && <ActivityIndicator style={{ marginTop: 16 }} color={colors.grey} />}
              {updates?.length === 0 && (
                <View style={styles.emptyUpdates}>
                  <Text style={styles.emptyTitle}>No updates yet</Text>
                  <Text style={styles.muted}>
                    {canEdit ? "Share progress, ask a question, or @mention a teammate to bring them in." : "Nothing's been posted here."}
                  </Text>
                </View>
              )}
              <View style={{ gap: 10 }}>
                {updates?.map((u) => {
                  const mine = u.author_id === detail.me.id;
                  const canDelete = mine || detail.canModerate;
                  return (
                    <UpdateCard
                      key={u.id}
                      update={u}
                      onOptions={mine || canDelete ? () => options(u, mine, canDelete) : undefined}
                    />
                  );
                })}
              </View>
            </>
          )}
        </ScrollView>

        {detail && !missing && (
          <View style={styles.footer}>
            {!canEdit ? (
              <Text style={styles.readOnly}>You can read updates on this board but not post them.</Text>
            ) : editingUpdate ? (
              <Composer
                key={editingUpdate.id}
                people={detail.people}
                meId={detail.me.id}
                initialBody={editingUpdate.body}
                submitLabel="Save"
                onSubmit={(body) => saveEdit(editingUpdate, body)}
                onCancel={() => setEditingUpdate(null)}
              />
            ) : (
              <Composer key="new" people={detail.people} meId={detail.me.id} submitLabel="Post" pending={posting} onSubmit={post} />
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      {notice && (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{notice}</Text>
        </View>
      )}

      {item && editingColumn && editing?.kind === "status" && (
        <StatusPicker
          title={editingColumn.title}
          labels={editingColumn.settings.labels ?? []}
          current={(item.data[editingColumn.id] as string | undefined) ?? null}
          onClose={() => setEditing(null)}
          onPick={(labelId) => {
            setEditing(null);
            void setValue(editingColumn, labelId);
          }}
        />
      )}
      {item && detail && editingColumn && editing?.kind === "person" && (
        <PeoplePicker
          title={editingColumn.title}
          people={detail.people}
          current={personIds(item.data[editingColumn.id])}
          onClose={() => setEditing(null)}
          onDone={(ids) => {
            setEditing(null);
            void setValue(editingColumn, ids);
          }}
        />
      )}
      {item && editingColumn && editing?.kind === "date" && (
        <DatePicker
          title={editingColumn.title}
          current={dateValue(editingColumn, item.data[editingColumn.id])?.to ?? null}
          onClose={() => setEditing(null)}
          onPick={(iso) => {
            setEditing(null);
            void setValue(editingColumn, iso);
          }}
        />
      )}
    </SafeAreaView>
  );
}

/** Every column with a value the phone can show. Status, People, Date and Checkbox can be changed. */
function Fields({
  detail,
  onEdit,
  onSet,
}: {
  detail: ItemDetail;
  onEdit: (column: Column, kind: "status" | "person" | "date") => void;
  onSet: (column: Column, value: Json) => void;
}) {
  const { item, canEdit } = detail;
  const today = todayIso();
  const shown = detail.columns.filter((c) => !["formula", "mirror"].includes(c.type));
  if (shown.length === 0) return null;
  const status = detail.columns.find((c) => c.type === "status");
  const statusLabel = status?.settings.labels?.find((l) => l.id === item.data[status.id]);
  const done = Boolean(statusLabel && DONE_RE.test(statusLabel.text));

  return (
    <View style={styles.fields}>
      {shown.map((c, i) => {
        const v = item.data[c.id];
        let value: React.ReactNode;
        switch (c.type) {
          case "status": {
            const label = c.settings.labels?.find((l) => l.id === v);
            value = <StatusPill label={label} onPress={canEdit ? () => onEdit(c, "status") : undefined} />;
            break;
          }
          case "person": {
            const ids = personIds(v);
            const people = ids.flatMap((pid) => detail.people.filter((p) => p.id === pid));
            value = (
              <View style={styles.personValue}>
                <PeopleStack people={people} onPress={canEdit ? () => onEdit(c, "person") : undefined} />
                {people.length === 1 && (
                  <Text style={styles.valueText} numberOfLines={1}>
                    {people[0].full_name || people[0].email}
                  </Text>
                )}
              </View>
            );
            break;
          }
          case "date":
          case "timeline": {
            const d = dateValue(c, v);
            const late = d !== null && d.to < today && !done;
            const editable = canEdit && c.type === "date";
            const text = d ? (d.from && d.from !== d.to ? `${formatDate(d.from)} – ${formatDate(d.to)}` : formatDate(d.to)) : "No date";
            value = (
              <Pressable
                onPress={editable ? () => onEdit(c, "date") : undefined}
                disabled={!editable}
                accessibilityRole={editable ? "button" : "text"}
                accessibilityLabel={`${c.title}: ${text}${editable ? ". Change date" : ""}`}
                hitSlop={6}
                style={styles.dateValue}
              >
                <Feather name="calendar" size={14} color={late ? colors.oxblood : colors.grey} />
                <Text style={[styles.valueText, late && styles.late, !d && styles.none]}>{text}</Text>
              </Pressable>
            );
            break;
          }
          case "checkbox": {
            const on = v === true;
            value = (
              <Pressable
                onPress={canEdit ? () => onSet(c, on ? null : true) : undefined}
                disabled={!canEdit}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: !canEdit }}
                accessibilityLabel={c.title}
                hitSlop={10}
                style={[styles.check, on && styles.checkOn]}
              >
                {on && <Feather name="check" size={15} color="#ffffff" />}
              </Pressable>
            );
            break;
          }
          default:
            value = <Text style={[styles.valueText, !display(c, v) && styles.none]}>{display(c, v) || "—"}</Text>;
        }
        return (
          <View key={c.id} style={[styles.field, i > 0 && styles.fieldDivider]}>
            <Text style={styles.fieldLabel} numberOfLines={2}>
              {c.title}
            </Text>
            <View style={styles.fieldValue}>{value}</View>
          </View>
        );
      })}
    </View>
  );
}

/** A value as plain text, for the columns the phone only shows. */
function display(c: Column, v: Json | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  switch (c.type) {
    case "number": {
      if (typeof v !== "number") return "";
      const s = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(v);
      const unit = (c.settings as { unit?: string }).unit;
      return unit ? `${unit}${s}` : s;
    }
    case "file":
      return Array.isArray(v) && v.length ? `${v.length} ${v.length === 1 ? "file" : "files"}` : "";
    case "connect":
      return Array.isArray(v) && v.length ? `${v.length} linked ${v.length === 1 ? "item" : "items"}` : "";
    case "time": {
      const total = v && typeof v === "object" && !Array.isArray(v) ? Number((v as { total?: unknown }).total) || 0 : 0;
      if (!total) return "";
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      return h ? `${h}h ${m}m` : `${m}m`;
    }
    default:
      return typeof v === "string" || typeof v === "number" ? String(v) : "";
  }
}

function UpdateCard({ update, onOptions }: { update: Update; onOptions?: () => void }) {
  const author = update.author;
  const name = author?.full_name || author?.email || "Former member";
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        {author ? <Avatar person={author} size={30} /> : <View style={styles.ghost} />}
        <View style={{ flex: 1 }}>
          <Text style={styles.author} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.when}>
            {timeAgo(update.created_at)}
            {update.edited_at ? " · edited" : ""}
          </Text>
        </View>
        {onOptions && (
          <Pressable onPress={onOptions} accessibilityRole="button" accessibilityLabel="Update options" hitSlop={10} style={{ padding: 4 }}>
            <Feather name="more-horizontal" size={18} color={colors.grey} />
          </Pressable>
        )}
      </View>
      <Text style={styles.body} selectable>
        {parts(update.body).map((p, i) =>
          "mention" in p ? (
            <Text key={i} style={styles.mention}>
              @{p.mention.name}
            </Text>
          ) : (
            p.text
          ),
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  topBar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingTop: 4, minHeight: 44 },
  back: { padding: 6 },
  topBarText: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  parent: { fontFamily: fonts.sans, fontSize: 13, color: colors.link },
  titleRow: { borderLeftWidth: 4, paddingLeft: 10 },
  title: { fontFamily: fonts.serif, fontSize: 28, color: colors.ink, lineHeight: 34 },
  muted: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey, lineHeight: 21 },
  error: { fontFamily: fonts.sans, fontSize: 14, color: colors.oxblood },
  fields: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 10, marginTop: 4 },
  field: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 48 },
  fieldDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  fieldLabel: { width: 110, fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  fieldValue: { flex: 1, alignItems: "flex-start" },
  valueText: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink },
  none: { color: colors.soft },
  late: { color: colors.oxblood, fontFamily: fonts.sansMedium },
  personValue: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  dateValue: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  updatesHeader: { flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 16 },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 22, color: colors.ink },
  count: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  emptyUpdates: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: "center",
    gap: 4,
  },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 18, color: colors.ink },
  card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 14, gap: 10 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  ghost: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.line },
  author: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.ink },
  when: { fontFamily: fonts.sans, fontSize: 12, color: colors.grey },
  body: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink, lineHeight: 22 },
  mention: { fontFamily: fonts.sansMedium, color: colors.oxblood, backgroundColor: colors.oxbloodTint },
  footer: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.cream },
  readOnly: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey, backgroundColor: colors.wash, borderRadius: 8, padding: 10 },
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 100,
    backgroundColor: colors.black,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toastText: { fontFamily: fonts.sans, fontSize: 15, color: colors.cream },
});
