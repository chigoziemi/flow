import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Avatar } from "@/components/avatar";
import type { Person } from "@/lib/boards";
import { deserialize, mentionName, serialize, type Mention } from "@/lib/mentions";
import { colors, fonts } from "@/lib/theme";

const MAX = 5000;

/**
 * A text box for updates. Typing @ suggests people on the board; the chosen ones are
 * stored inline as @[Name](id), the same format as the web.
 */
export function Composer({
  people,
  meId,
  initialBody = "",
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  people: Person[];
  meId: string;
  initialBody?: string;
  submitLabel: string;
  pending?: boolean;
  /** Resolves true once posted, so the box can empty itself. */
  onSubmit: (body: string) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [initial] = useState(() => deserialize(initialBody));
  const [text, setText] = useState(initial.text);
  const [mentions, setMentions] = useState<Mention[]>(initial.mentions);
  const [cursor, setCursor] = useState(initial.text.length);
  // After a mention is picked, move the caret to just past it; then let go again.
  const [caret, setCaret] = useState<{ start: number; end: number } | undefined>();

  // "@an" right before the cursor, at the start or after a space.
  const query = /(?:^|\s)@([^\s@]{0,30})$/.exec(text.slice(0, cursor))?.[1];
  const matches =
    query === undefined
      ? []
      : people
          .filter((p) => p.id !== meId)
          .filter((p) => {
            const q = query.toLowerCase();
            return (p.full_name ?? "").toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || (p.email ?? "").toLowerCase().startsWith(q);
          })
          .slice(0, 5);

  function pick(p: Person) {
    const name = mentionName(p.full_name || p.email || "someone");
    const before = text.slice(0, cursor).replace(/@[^\s@]{0,30}$/, `@${name} `);
    const after = text.slice(cursor);
    setText(before + after);
    setCursor(before.length);
    setCaret({ start: before.length, end: before.length });
    setMentions((m) => (m.some((x) => x.id === p.id) ? m : [...m, { id: p.id, name }]));
  }

  async function submit() {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    const kept = mentions.filter((m) => trimmed.includes(`@${m.name}`));
    if (await onSubmit(serialize(trimmed, kept))) {
      setText("");
      setMentions([]);
      setCursor(0);
    }
  }

  const empty = text.trim().length === 0;

  return (
    <View style={styles.wrap}>
      {matches.length > 0 && (
        <ScrollView style={styles.suggestions} keyboardShouldPersistTaps="always">
          {matches.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => pick(p)}
              accessibilityRole="button"
              accessibilityLabel={`Mention ${p.full_name || p.email}`}
              style={({ pressed }) => [styles.suggestion, pressed && { backgroundColor: colors.wash }]}
            >
              <Avatar person={p} size={26} />
              <Text style={styles.suggestionName} numberOfLines={1}>
                {p.full_name || p.email}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={styles.box}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSelectionChange={(e) => {
            setCursor(e.nativeEvent.selection.end);
            if (caret && e.nativeEvent.selection.end === caret.end) setCaret(undefined);
          }}
          selection={caret}
          placeholder="Write an update, @ to mention someone"
          placeholderTextColor={colors.soft}
          multiline
          maxLength={MAX}
          autoFocus={Boolean(initialBody)}
          style={styles.input}
          accessibilityLabel="Update"
        />
        <View style={styles.actions}>
          {onCancel && (
            <Pressable onPress={onCancel} accessibilityRole="button" hitSlop={8} style={styles.cancel}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => void submit()}
            disabled={empty || pending}
            accessibilityRole="button"
            accessibilityLabel={submitLabel}
            accessibilityState={{ disabled: empty || pending }}
            style={({ pressed }) => [styles.send, (empty || pending) && { opacity: 0.4 }, pressed && { opacity: 0.8 }]}
          >
            {pending ? (
              <ActivityIndicator size="small" color={colors.cream} />
            ) : (
              <>
                <Text style={styles.sendText}>{submitLabel}</Text>
                <Feather name="arrow-up" size={15} color={colors.cream} />
              </>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  suggestions: {
    maxHeight: 180,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
  },
  suggestion: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  suggestionName: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: colors.ink },
  box: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10, gap: 8 },
  input: {
    minHeight: 40,
    maxHeight: 160,
    fontFamily: fonts.sans,
    fontSize: 16,
    color: colors.ink,
    textAlignVertical: "top",
    padding: 0,
  },
  actions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 14 },
  cancel: { paddingVertical: 6 },
  cancelText: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.grey },
  send: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.black,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 84,
    justifyContent: "center",
  },
  sendText: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.cream },
});
