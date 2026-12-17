import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "./auth";
import { loadNotifications, markRead as markReadOnServer, type FlowNotification } from "./notifications";
import { registerForPush, type PushStatus } from "./push";
import { supabase } from "./supabase";

type State = {
  list: FlowNotification[] | null;
  error: string | null;
  unread: number;
  pushStatus: PushStatus | null;
  refresh: () => Promise<void>;
  markRead: (ids: string[]) => Promise<void>;
  enablePush: () => Promise<void>;
};

const NotificationsContext = createContext<State | null>(null);

/**
 * Notifications for the signed-in person: loaded on launch, kept live over
 * Supabase Realtime, counted for the tab and app-icon badges. Also registers the
 * phone for push and opens the Notifications tab when a push is tapped.
 */
export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [list, setList] = useState<FlowNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<PushStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      setList(await loadNotifications());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load notifications.");
    }
  }, []);

  const markRead = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const read_at = new Date().toISOString();
    setList((l) => l?.map((n) => (ids.includes(n.id) && !n.read_at ? { ...n, read_at } : n)) ?? l);
    await markReadOnServer(ids);
  }, []);

  // Load now, follow changes live, and catch up whenever the app comes back to the front.
  useEffect(() => {
    if (!userId) return;
    loadNotifications().then(
      (l) => {
        setList(l);
        setError(null);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load notifications."),
    );
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, () => {
        void refresh();
      })
      .subscribe();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refresh();
    });
    return () => {
      sub.remove();
      void supabase.removeChannel(channel);
    };
  }, [userId, refresh]);

  // Ask for push once signed in. The system only ever shows the prompt once.
  useEffect(() => {
    if (!userId) return;
    void registerForPush({ ask: true }).then(setPushStatus);
  }, [userId]);

  const enablePush = useCallback(async () => {
    setPushStatus(await registerForPush({ ask: true }));
  }, []);

  const unread = list?.filter((n) => !n.read_at).length ?? 0;

  // Keep the app icon's badge in step with what's unread.
  useEffect(() => {
    if (list) void Notifications.setBadgeCountAsync(unread).catch(() => undefined);
  }, [list, unread]);

  // Tapping a push opens its item (or board) and marks it read, whether the app was
  // running or the tap launched it.
  useEffect(() => {
    if (!userId) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const data = response.notification.request.content.data as
        | { notificationId?: string; itemId?: string | null; boardId?: string | null }
        | undefined;
      if (data?.notificationId) void markRead([data.notificationId]);
      // Open what it's about, with the Notifications tab underneath for Back.
      router.navigate("/notifications");
      if (data?.itemId) router.push({ pathname: "/item/[id]", params: { id: data.itemId } });
      else if (data?.boardId) router.push({ pathname: "/board/[id]", params: { id: data.boardId } });
      Notifications.clearLastNotificationResponse();
    };
    void Notifications.getLastNotificationResponseAsync().then(open);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [userId, markRead]);

  return (
    <NotificationsContext.Provider value={{ list, error, unread, pushStatus, refresh, markRead, enablePush }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const value = useContext(NotificationsContext);
  if (!value) throw new Error("useNotifications needs a NotificationsProvider");
  return value;
}
