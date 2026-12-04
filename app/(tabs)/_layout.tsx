import { useEffect, useState } from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { THEME } from "@/constants/theme";
import { useAuth } from "@/stores/AuthContext";
import {
  getNotifications,
  getThreads,
  subscribeForumUnreadCount,
} from "@/lib/forum";

export default function TabLayout() {
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const [forumUnread, setForumUnread] = useState(0);

  useEffect(() => {
    const unsubscribe = subscribeForumUnreadCount(setForumUnread);
    return unsubscribe;
  }, []);

  useEffect(() => {
    const uid = session?.user.id;
    if (!uid) return;
    let cancelled = false;
    (async () => {
      try {
        const threads = await getThreads(uid);
        const ownPosts = threads.filter((p) => p.author_id === uid);
        const notifs = await getNotifications(uid, ownPosts);
        if (!cancelled) {
          setForumUnread(notifs.filter((n) => !n.is_read).length);
        }
      } catch {
        // non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user.id]);

  const badgeCount = session?.user.id ? forumUnread : 0;

  const bottomInset = Math.max(8, insets.bottom);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: THEME.colors.textPrimary,
        tabBarInactiveTintColor: THEME.colors.textSecondary,
        tabBarStyle: {
          backgroundColor: THEME.colors.surface,
          borderTopColor: THEME.colors.border,
          borderTopWidth: 1,
          height: 56 + bottomInset,
          paddingTop: 6,
          paddingBottom: bottomInset,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2,
        },
        headerStyle: {
          backgroundColor: THEME.colors.surface,
        },
        headerTintColor: THEME.colors.textPrimary,
        headerTitleStyle: {
          fontWeight: "700",
          color: THEME.colors.textPrimary,
        },
        headerShadowVisible: false,
        headerShown: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Discover",
          tabBarLabel: "Discover",
          tabBarIcon: ({ focused, color }) => (
            <Ionicons
              name={focused ? "home" : "home-outline"}
              size={22}
              color={typeof color === "string" ? color : THEME.colors.textPrimary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="snap"
        options={{
          title: "Snap",
          tabBarLabel: "Snap",
          tabBarIcon: ({ focused, color }) => (
            <Ionicons
              name={focused ? "camera" : "camera-outline"}
              size={22}
              color={typeof color === "string" ? color : THEME.colors.textPrimary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="pantry"
        options={{
          title: "Pantry",
          tabBarLabel: "Pantry",
          tabBarIcon: ({ focused, color }) => (
            <Ionicons
              name={focused ? "leaf" : "leaf-outline"}
              size={22}
              color={typeof color === "string" ? color : THEME.colors.textPrimary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="cookbook"
        options={{
          title: "Cookbook",
          tabBarLabel: "Cookbook",
          tabBarIcon: ({ focused, color }) => (
            <Ionicons
              name={focused ? "book" : "book-outline"}
              size={22}
              color={typeof color === "string" ? color : THEME.colors.textPrimary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="forum"
        options={{
          title: "Community",
          tabBarLabel: "Community",
          tabBarBadge:
            badgeCount > 0 ? (badgeCount > 9 ? "9+" : badgeCount) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: THEME.colors.brand,
            color: THEME.colors.textPrimary,
            fontSize: 10,
            fontWeight: "800",
          },
          tabBarIcon: ({ focused, color }) => (
            <Ionicons
              name={focused ? "people" : "people-outline"}
              size={22}
              color={typeof color === "string" ? color : THEME.colors.textPrimary}
            />
          ),
        }}
      />
    </Tabs>
  );
}
