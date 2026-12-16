import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { colors, fonts } from "@/lib/theme";

type FieldProps = TextInputProps & { label: string };

export function TextField({ label, style, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.soft} style={[styles.input, style]} {...input} />
    </View>
  );
}

/** A password box with a show/hide toggle. */
export function PasswordField({ label, ...input }: FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor={colors.soft}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { paddingRight: 48 }]}
          {...input}
        />
        <Pressable
          onPress={() => setShown((s) => !s)}
          accessibilityRole="button"
          accessibilityLabel={shown ? "Hide password" : "Show password"}
          hitSlop={8}
          style={styles.eye}
        >
          <Feather name={shown ? "eye-off" : "eye"} size={18} color={colors.grey} />
        </Pressable>
      </View>
    </View>
  );
}

export function Button({
  title,
  onPress,
  pending,
  variant = "primary",
  disabled,
}: {
  title: string;
  onPress: () => void;
  pending?: boolean;
  variant?: "primary" | "danger" | "quiet";
  disabled?: boolean;
}) {
  const bg = variant === "primary" ? colors.black : variant === "danger" ? colors.danger : "transparent";
  const fg = variant === "quiet" ? colors.ink : variant === "primary" ? colors.cream : "#ffffff";
  return (
    <Pressable
      onPress={onPress}
      disabled={pending || disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: pending || disabled, busy: pending }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: pending || disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === "quiet" && { borderWidth: 1, borderColor: colors.line },
      ]}
    >
      {pending ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  return (
    <Text accessibilityRole="alert" style={styles.error}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.ink },
  input: {
    fontFamily: fonts.sans,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  eye: { position: "absolute", right: 14, top: 0, bottom: 0, justifyContent: "center" },
  button: { borderRadius: 8, paddingVertical: 14, alignItems: "center", justifyContent: "center", minHeight: 48 },
  buttonText: { fontFamily: fonts.sansMedium, fontSize: 16 },
  error: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.oxblood,
    backgroundColor: colors.oxbloodTint,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
