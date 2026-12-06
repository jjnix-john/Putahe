import { useEffect, useState } from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { THEME } from "@/constants/theme";
import { useAuth } from "@/stores/AuthContext";
import { useTheme } from "@/stores/ThemeContext";
import {
  getNotifications,
  getOwnPostSummaries,
  subscribeForumUnreadCount,
} from "@/lib/forum";

export default function TabLayout() {
  const { session } = useAuth();
  const { colors } = useTheme();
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
        const ownPosts = await getOwnPostSummaries(uid);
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
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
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
          backgroundColor: colors.surface,
        },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: {
          fontWeight: "700",
          color: colors.textPrimary,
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
            backgroundColor: colors.brand,
            color: colors.brandTextOnBrand,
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
