import { Feather } from "@expo/vector-icons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { loadHome, type HomeBoard, type HomeData } from "@/lib/boards";
import { colors, fonts, labelColor } from "@/lib/theme";

export default function HomeScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [home, setHome] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setHome(await loadHome(userId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your boards.");
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const empty = home && home.workspaces.every((w) => w.boards.length === 0) && home.shared.length === 0;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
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
      >
        <Text style={styles.title}>Welcome back{home?.firstName ? `, ${home.firstName}` : ""}.</Text>
        <Text style={styles.subtitle}>Pick up a board.</Text>
        {error && <Text style={styles.error}>{error}</Text>}
        {!home && !error && <ActivityIndicator style={{ marginTop: 48 }} color={colors.grey} />}

        {home?.workspaces.map((ws) => (
          <View key={ws.id} style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={[styles.wsBadge, { backgroundColor: labelColor(ws.color) }]}>
                <Text style={styles.wsInitial}>{ws.name[0]?.toUpperCase()}</Text>
              </View>
              <Text style={styles.sectionTitle} numberOfLines={1}>
                {ws.name}
              </Text>
              <Text style={styles.count}>
                {ws.boards.length} {ws.boards.length === 1 ? "board" : "boards"}
              </Text>
            </View>
            {ws.boards.length === 0 ? (
              <Text style={styles.none}>No boards yet. Create one on the web.</Text>
            ) : (
              <BoardList boards={ws.boards} />
            )}
          </View>
        ))}

        {home && home.shared.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Shared with me</Text>
              <Text style={styles.count}>
                {home.shared.length} {home.shared.length === 1 ? "board" : "boards"}
              </Text>
            </View>
            <BoardList boards={home.shared} />
          </View>
        )}

        {empty && (
          <Text style={[styles.none, { marginTop: 24 }]}>
            Boards you create or are invited to show up here.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function BoardList({ boards }: { boards: HomeBoard[] }) {
  return (
    <View style={styles.list}>
      {boards.map((b, i) => (
        <Link key={b.id} href={{ pathname: "/board/[id]", params: { id: b.id } }} asChild>
          <Pressable
            accessibilityRole="link"
            style={({ pressed }) => [styles.row, i > 0 && styles.rowDivider, pressed && { backgroundColor: colors.wash }]}
          >
            <View style={styles.icon}>
              <Feather name="grid" size={16} color={colors.ochre} />
            </View>
            <Text style={styles.boardName} numberOfLines={1}>
              {b.name}
            </Text>
            {b.private && <Feather name="lock" size={14} color={colors.grey} accessibilityLabel="Private" />}
            <Feather name="chevron-right" size={18} color={colors.soft} />
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  title: { fontFamily: fonts.serif, fontSize: 34, color: colors.ink },
  subtitle: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey, marginTop: 4 },
  error: { fontFamily: fonts.sans, fontSize: 14, color: colors.oxblood, marginTop: 12 },
  section: { marginTop: 28 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  wsBadge: { width: 24, height: 24, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  wsInitial: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: "#ffffff" },
  sectionTitle: { flexShrink: 1, fontFamily: fonts.sansMedium, fontSize: 16, color: colors.ink },
  count: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  none: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey },
  list: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 10, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  icon: { width: 32, height: 32, borderRadius: 6, backgroundColor: colors.ochreTint, alignItems: "center", justifyContent: "center" },
  boardName: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 16, color: colors.ink },
});
