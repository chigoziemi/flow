"use client";

import type {
  RealtimeChannel,
  RealtimeChannelOptions,
} from "@supabase/supabase-js";
import { createClient } from "./client";

/**
 * Opens a Realtime channel and returns its cleanup.
 *
 * supabase.channel(topic) hands back an existing channel with the same topic,
 * and removing one only finishes after a server round trip. So when an effect
 * re-runs quickly (React does this on purpose in development, and on fast
 * remounts), a plain channel() call can attach new listeners to the channel
 * that's being closed, and events arrive with nobody listening. Here any
 * leftover channel is fully removed before a fresh one is made.
 */
export function openChannel(
  topic: string,
  options: RealtimeChannelOptions | undefined,
  setup: (channel: RealtimeChannel) => void,
  onSubscribed?: (channel: RealtimeChannel) => void,
) {
  const supabase = createClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;

  void (async () => {
    const stale = supabase
      .getChannels()
      .find((c) => c.topic === `realtime:${topic}`);
    if (stale) await supabase.removeChannel(stale);
    await supabase.realtime.setAuth();
    if (closed) return;
    const ch = supabase.channel(topic, options);
    channel = ch;
    setup(ch);
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED" && !closed) onSubscribed?.(ch);
    });
  })();

  return () => {
    closed = true;
    if (channel) void supabase.removeChannel(channel);
  };
}
