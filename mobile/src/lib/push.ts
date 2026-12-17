import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";

/**
 * Push notifications. Flow's database sends a push through Expo for every new
 * notification to each phone registered for that person (see private.send_push).
 * This file asks for permission, registers the phone's Expo push token, and
 * removes it again on sign-out so the next person on the phone doesn't get them.
 */

const TOKEN_KEY = "flow.pushToken";

export type PushStatus =
  | "registered"
  | "denied" // the person said no; only the phone's Settings can change it
  | "simulator" // push needs a real device
  | "expo-go" // Android push doesn't work in Expo Go; needs a development build
  | "no-project" // no EAS project id yet (run `eas init`)
  | "error";

// While the app is open, still show the banner and play the sound.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Registers this phone for the signed-in person. With `ask`, shows the system
 * permission prompt if the person hasn't been asked yet.
 */
export async function registerForPush({ ask }: { ask: boolean }): Promise<PushStatus> {
  if (!Device.isDevice) return "simulator";
  if (Platform.OS === "android" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return "expo-go";

  let step = "setting up the notification channel";
  lastPushError = null;
  try {
    // Android 13+ only shows the permission prompt once a channel exists. The server sends to "default".
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Flow notifications",
        importance: AndroidImportance.HIGH,
        lightColor: "#7A2E2A",
      });
    }

    step = "checking permission";
    let { status, canAskAgain } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask && canAskAgain) {
      step = "asking for permission";
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== "granted") return "denied";

    const id = projectId();
    if (!id) return "no-project";
    // This waits on Firebase and Expo's servers, and can hang rather than fail.
    step = "getting a push token";
    const { data: token } = await withTimeout(Notifications.getExpoPushTokenAsync({ projectId: id }), 20_000);

    step = "saving the token";
    const { error } = await withTimeout(
      Promise.resolve(
        supabase.rpc("register_push_token", {
          p_token: token,
          p_platform: Platform.OS === "ios" ? "ios" : "android",
        }),
      ),
      15_000,
    );
    if (error) throw new Error(error.message);
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return "registered";
  } catch (e) {
    lastPushError = `While ${step}: ${e instanceof Error ? e.message : String(e)}`;
    console.warn("Couldn't register for push notifications.", lastPushError);
    return "error";
  }
}

/** What went wrong the last time registering failed, for the developer banner. */
export let lastPushError: string | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer after ${ms / 1000}s`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

/** Stops pushes to this phone. Call before signing out, while the session still works. */
export async function unregisterPush() {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await supabase.from("push_tokens").delete().eq("token", token);
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/** Signs out, after taking this phone off the person's push list. */
export async function signOut() {
  try {
    await unregisterPush();
  } catch {
    // Not worth blocking sign-out; the server drops dead tokens on its own.
  }
  await Notifications.setBadgeCountAsync(0).catch(() => undefined);
  await supabase.auth.signOut({ scope: "local" });
}
