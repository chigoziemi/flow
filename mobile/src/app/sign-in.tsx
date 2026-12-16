import * as Linking from "expo-linking";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, ErrorText, PasswordField, TextField } from "@/components/form";
import { SITE_URL, supabase } from "@/lib/supabase";
import { colors, fonts } from "@/lib/theme";

/** Same wording as the web app for the errors people actually hit. */
function friendly(message: string) {
  if (/invalid login credentials/i.test(message)) return "That email and password don't match.";
  if (/email not confirmed/i.test(message)) return "Confirm your email first: open the link we sent you.";
  if (/network|fetch/i.test(message)) return "Can't reach Flow. Check your connection and try again.";
  return message;
}

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setPending(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    // On success the session change swaps this screen for the app.
    if (error) {
      setError(friendly(error.message));
      setPending(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <View style={styles.mark}>
              <View style={[styles.bar, { backgroundColor: colors.oxblood, width: 16 }]} />
              <View style={[styles.bar, { backgroundColor: colors.ochre, width: 22 }]} />
              <View style={[styles.bar, { backgroundColor: colors.cream, width: 12 }]} />
            </View>
            <Text style={styles.wordmark}>Flow</Text>
          </View>

          <View style={styles.form}>
            <View style={{ gap: 4 }}>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>Sign in to pick up where your team left off.</Text>
            </View>
            <TextField
              label="Work email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
              returnKeyType="next"
            />
            <PasswordField
              label="Password"
              value={password}
              onChangeText={setPassword}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={signIn}
            />
            {error && <ErrorText>{error}</ErrorText>}
            <Button title="Sign in" onPress={signIn} pending={pending} />
            <View style={styles.links}>
              <Pressable onPress={() => Linking.openURL(`${SITE_URL}/forgot-password`)} accessibilityRole="link">
                <Text style={styles.link}>Forgot password?</Text>
              </Pressable>
              <Pressable onPress={() => Linking.openURL(`${SITE_URL}/signup`)} accessibilityRole="link">
                <Text style={styles.link}>Create an account</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  scroll: { flexGrow: 1, padding: 24, justifyContent: "center", gap: 40 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "center" },
  mark: { gap: 3, backgroundColor: colors.black, padding: 8, borderRadius: 8 },
  bar: { height: 4, borderRadius: 2 },
  wordmark: { fontFamily: fonts.serif, fontSize: 30, color: colors.ink },
  form: { gap: 18 },
  title: { fontFamily: fonts.serif, fontSize: 32, color: colors.ink },
  subtitle: { fontFamily: fonts.sans, fontSize: 15, color: colors.grey },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  link: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.link },
});
