import * as Linking from "expo-linking";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, ErrorText, PasswordField } from "@/components/form";
import { useAuth } from "@/lib/auth";
import { SITE_URL, supabase } from "@/lib/supabase";
import { colors, fonts, labelColor } from "@/lib/theme";
import type { Profile } from "@/lib/types";

type DeletionCheck = {
  blockers: { workspace_id: string; name: string; reason: "shared" | "paid" }[];
  deletes: { workspace_id: string; name: string }[];
};

function initials(name: string | null | undefined, email?: string | null) {
  const parts = (name || email || "?").trim().split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function AccountScreen() {
  const { session } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [check, setCheck] = useState<DeletionCheck | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const id = session?.user.id;
      if (!id) return;
      void supabase
        .from("profiles")
        .select("id, email, full_name, avatar_color")
        .eq("id", id)
        .maybeSingle()
        .then(({ data }) => setProfile(data as Profile | null));
      void supabase.rpc("account_deletion_check").then(({ data }) => setCheck(data as DeletionCheck | null));
    }, [session?.user.id]),
  );

  async function deleteAccount() {
    if (!password) {
      setError("Enter your password to confirm.");
      return;
    }
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`${SITE_URL}/api/app/account`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!res.ok) {
        setError(body?.error?.message ?? "Couldn't delete your account. Try again.");
        setDeleting(false);
        return;
      }
      // The account is gone; drop the stored session, which returns to sign-in.
      await supabase.auth.signOut({ scope: "local" });
      Alert.alert("Account deleted", "Your account has been deleted. Thanks for using Flow.");
    } catch {
      setError("Can't reach Flow. Check your connection and try again.");
      setDeleting(false);
    }
  }

  function confirmDelete() {
    if (!password) {
      setError("Enter your password to confirm.");
      return;
    }
    const gone = check?.deletes.map((d) => `“${d.name}”`).join(", ");
    Alert.alert(
      "Delete your account?",
      check?.deletes.length
        ? `Only you use ${gone}, so ${check.deletes.length === 1 ? "it is" : "they are"} deleted too, with every board and file in ${check.deletes.length === 1 ? "it" : "them"}. This can't be undone.`
        : "You'll be removed from every workspace you're in. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete my account", style: "destructive", onPress: () => void deleteAccount() },
      ],
    );
  }

  const name = profile?.full_name || profile?.email || session?.user.email || "";

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Account</Text>

          <View style={styles.card}>
            <View style={styles.me}>
              <View style={[styles.avatar, { backgroundColor: labelColor(profile?.avatar_color ?? "oxblood") }]}>
                <Text style={styles.avatarText}>{initials(profile?.full_name, profile?.email ?? session?.user.email)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.email} numberOfLines={1}>
                  {profile?.email ?? session?.user.email}
                </Text>
              </View>
            </View>
            <Text style={styles.hint}>Change your name, password and email digest in Flow on the web.</Text>
            <Pressable onPress={() => Linking.openURL(`${SITE_URL}/settings`)} accessibilityRole="link">
              <Text style={styles.link}>Open account settings</Text>
            </Pressable>
            <Button title="Sign out" variant="quiet" onPress={() => void supabase.auth.signOut({ scope: "local" })} />
          </View>

          <View style={[styles.card, { borderColor: "rgba(122,46,42,0.3)" }]}>
            <Text style={styles.cardTitle}>Delete account</Text>
            <Text style={styles.hint}>
              Removes you from every workspace and signs you out everywhere. Your comments stay on shared boards, shown as
              “Former member”. This can’t be undone.
            </Text>
            {check && check.blockers.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={styles.strong}>Before you can delete your account:</Text>
                {check.blockers.map((b) => (
                  <Text key={b.workspace_id} style={styles.body}>
                    {"•  "}
                    {b.reason === "shared"
                      ? `You own “${b.name}”, which other people use. In Flow on the web, open its members and make one of them the owner.`
                      : `“${b.name}” has a paid plan. Cancel it in the workspace's billing page on the web first.`}
                  </Text>
                ))}
              </View>
            ) : (
              <View style={{ gap: 14 }}>
                {check && check.deletes.length > 0 && (
                  <Text style={styles.body}>
                    These workspaces are only used by you and will be deleted with your account:{" "}
                    <Text style={styles.strong}>{check.deletes.map((d) => d.name).join(", ")}</Text>.
                  </Text>
                )}
                <PasswordField
                  label="Your password"
                  value={password}
                  onChangeText={setPassword}
                  autoComplete="current-password"
                  textContentType="password"
                />
                {error && <ErrorText>{error}</ErrorText>}
                <Button title="Delete account" variant="danger" onPress={confirmDelete} pending={deleting} disabled={!check} />
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  title: { fontFamily: fonts.serif, fontSize: 34, color: colors.ink, paddingTop: 0 },
  card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 18, gap: 14 },
  cardTitle: { fontFamily: fonts.serif, fontSize: 24, color: colors.ink },
  me: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: "#ffffff" },
  name: { fontFamily: fonts.sansMedium, fontSize: 17, color: colors.ink },
  email: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey },
  hint: { fontFamily: fonts.sans, fontSize: 14, color: colors.grey, lineHeight: 20 },
  body: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink, lineHeight: 21 },
  strong: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.ink },
  link: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.link },
});
