import { Feather } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { NotificationsProvider, useNotifications } from "@/lib/notifications-context";
import { colors, fonts } from "@/lib/theme";

export default function TabsLayout() {
  return (
    <NotificationsProvider>
      <AppTabs />
    </NotificationsProvider>
  );
}

function AppTabs() {
  const { unread } = useNotifications();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.cream },
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.grey,
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.sansMedium, fontSize: 12 },
        tabBarBadgeStyle: { backgroundColor: colors.oxblood, color: "#ffffff", fontFamily: fonts.sansMedium, fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, size }) => <Feather name="home" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="my-work"
        options={{
          title: "My work",
          tabBarIcon: ({ color, size }) => <Feather name="check-square" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Notifications",
          tabBarBadge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
          tabBarAccessibilityLabel: unread > 0 ? `Notifications, ${unread} unread` : "Notifications",
          tabBarIcon: ({ color, size }) => <Feather name="bell" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: "Account",
          tabBarIcon: ({ color, size }) => <Feather name="user" color={color as string} size={size} />,
        }}
      />
    </Tabs>
  );
}
