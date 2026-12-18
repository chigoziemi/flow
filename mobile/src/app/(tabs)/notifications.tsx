import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { describe, plain, timeAgo, type FlowNotification, type NotificationKind } from "@/lib/notifications";
import { useNotifications } from "@/lib/notifications-context";
import { lastPushError, type PushStatus } from "@/lib/push";
import { colors, fonts, labelColor } from "@/lib/theme";

const KIND: Record<NotificationKind, { icon: keyof typeof Feather.glyphMap; color: string }> = {
  mention: { icon: "at-sign", color: "oxblood" },
  assigned: { icon: "user-check", color: "ochre" },
  invited: { icon: "user-plus", color: "slate" },
  automation: { icon: "zap", color: "plum" },
  reminder: { icon: "clock", color: "sage" },
  doc_mention: { icon: "at-sign", color: "oxblood" },
  doc_comment: { icon: "message-square", color: "teal" },
};

export default function NotificationsScreen() {
  const { list, error, unread, pushStatus, refresh, markRead, enablePush } = useNotifications();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [refreshing, setRefreshing] = useState(false);
  const shown = filter === "unread" ? (list ?? []).filter((n) => !n.read_at) : (list ?? []);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <FlatList
        data={shown}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.grey}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 14, paddingTop: 16, paddingBottom: 12 }}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>Notifications</Text>
              {unread > 0 && (
                <Pressable
                  onPress={() => void markRead((list ?? []).filter((n) => !n.read_at).map((n) => n.id))}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={styles.link}>Mark all read</Text>
                </Pressable>
              )}
            </View>
            <PushBanner status={pushStatus} onEnable={enablePush} />
            <View style={styles.segment} accessibilityRole="tablist">
              {(["all", "unread"] as const).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setFilter(f)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: filter === f }}
                  style={[styles.segmentItem, filter === f && styles.segmentOn]}
                >
                  <Text style={[styles.segmentText, filter === f && styles.segmentTextOn]}>
                    {f === "all" ? "All" : `Unread${unread ? ` (${unread})` : ""}`}
                  </Text>
                </Pressable>
              ))}
            </View>
            {error && <Text style={styles.error}>{error}</Text>}
          </View>
        }
        renderItem={({ item }) => (
          <Row
            n={item}
            onPress={() => {
              void markRead(item.read_at ? [] : [item.id]);
              openTarget(item);
            }}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 6 }} />}
        ListEmptyComponent={
          list === null ? (
            error ? undefined : <ActivityIndicator style={{ marginTop: 48 }} color={colors.grey} />
          ) : (
            <View style={styles.empty}>
              <Feather name="bell" size={28} color={colors.soft} />
              <Text style={styles.emptyTitle}>{filter === "unread" ? "You're all caught up" : "No notifications yet"}</Text>
              <Text style={styles.emptyText}>
                You’ll hear here when someone mentions you, assigns you something or adds you to a board.
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

function Row({ n, onPress }: { n: FlowNotification; onPress: () => void }) {
  const { lead, rest } = describe(n);
  const kind = KIND[n.kind] ?? KIND.invited;
  const unread = !n.read_at;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread. " : ""}${lead}${rest}. ${timeAgo(n.created_at)}`}
      accessibilityHint={n.item || n.board ? "Opens it" : unread ? "Marks it read" : undefined}
      style={({ pressed }) => [styles.row, unread && styles.rowUnread, pressed && { opacity: 0.85 }]}
    >
      <View>
        {n.actor ? (
          <Avatar person={n.actor} size={38} />
        ) : (
          <View style={styles.systemIcon}>
            <Feather name={n.kind === "reminder" ? "clock" : n.kind === "automation" ? "zap" : "bell"} size={17} color={colors.grey} />
          </View>
        )}
        <View style={styles.kindBadge}>
          <View style={[styles.kindDot, { backgroundColor: labelColor(kind.color) }]}>
            <Feather name={kind.icon} size={10} color="#ffffff" />
          </View>
        </View>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.sentence}>
          <Text style={styles.lead}>{lead}</Text>
          {rest}
        </Text>
        {n.kind === "mention" && n.update && (
          <Text style={styles.quote} numberOfLines={2}>
            “{plain(n.update.body)}”
          </Text>
        )}
        <Text style={styles.meta}>
          {timeAgo(n.created_at)}
          {n.board ? ` · ${n.board.name}` : ""}
        </Text>
      </View>
      {unread && <View style={styles.unreadDot} />}
    </Pressable>
  );
}

/** Opens what a notification is about: its item, or else its board. */
function openTarget(n: FlowNotification) {
  if (n.item_id && n.item) router.push({ pathname: "/item/[id]", params: { id: n.item_id } });
  else if (n.board_id && n.board) router.push({ pathname: "/board/[id]", params: { id: n.board_id } });
}

/** Explains why pushes aren't arriving, when there's something the person (or we) can do. */
function PushBanner({ status, onEnable }: { status: PushStatus | null; onEnable: () => Promise<void> }) {
  if (status === "denied") {
    return (
      <View style={styles.banner}>
        <Feather name="bell-off" size={18} color={colors.ink} />
        <Text style={styles.bannerText}>Notifications are turned off for Flow, so nothing reaches your lock screen.</Text>
        <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>Settings</Text>
        </Pressable>
      </View>
    );
  }
  if (status === "error") {
    return (
      <View style={styles.banner}>
        <Feather name="alert-circle" size={18} color={colors.ink} />
        <Text style={styles.bannerText}>
          Couldn’t set up push notifications on this phone.
          {__DEV__ && lastPushError ? `\n${lastPushError}` : ""}
        </Text>
        <Pressable onPress={() => void onEnable()} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  // Only seen while developing.
  if (__DEV__ && (status === null || status === "registered")) {
    return (
      <View style={[styles.banner, { backgroundColor: colors.wash }]}>
        <Feather name={status ? "check" : "loader"} size={18} color={colors.grey} />
        <Text style={[styles.bannerText, { color: colors.grey }]}>
          {status ? "Push is on for this phone." : "Setting up push notifications…"}
        </Text>
      </View>
    );
  }
  if (__DEV__ && (status === "expo-go" || status === "no-project" || status === "simulator")) {
    const why =
      status === "expo-go"
        ? "Push needs a development build on Android (Expo Go can't receive it)."
        : status === "no-project"
          ? "Push is off: run `npx eas-cli@latest init` to give the app an Expo project id."
          : "Push needs a real phone, not a simulator.";
    return (
      <View style={[styles.banner, { backgroundColor: colors.wash }]}>
        <Feather name="info" size={18} color={colors.grey} />
        <Text style={[styles.bannerText, { color: colors.grey }]}>{why}</Text>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  titleRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  title: { fontFamily: fonts.serif, fontSize: 34, color: colors.ink },
  link: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.link },
  segment: { flexDirection: "row", backgroundColor: colors.wash, borderRadius: 8, padding: 3, alignSelf: "flex-start" },
  segmentItem: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 6 },
  segmentOn: { backgroundColor: colors.paper },
  segmentText: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.grey },
  segmentTextOn: { color: colors.ink },
  error: { fontFamily: fonts.sans, fontSize: 14, color: colors.oxblood },
  row: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    padding: 12,
  },
  rowUnread: { backgroundColor: colors.ochreTint, borderColor: "#ecdcb8" },
  systemIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.wash, alignItems: "center", justifyContent: "center" },
  kindBadge: { position: "absolute", right: -4, bottom: -4, backgroundColor: colors.paper, borderRadius: 10, padding: 2 },
  kindDot: { width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  sentence: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink, lineHeight: 21 },
  lead: { fontFamily: fonts.sansMedium },
  quote: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey, lineHeight: 20 },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.grey },
  unreadDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.oxblood, marginTop: 6 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.ochreTint,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bannerText: { flex: 1, fontFamily: fonts.sans, fontSize: 14, color: colors.ink, lineHeight: 19 },
  empty: { marginTop: 48, alignItems: "center", gap: 8, paddingHorizontal: 24 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 22, color: colors.ink },
  emptyText: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey, textAlign: "center", lineHeight: 21 },
});
