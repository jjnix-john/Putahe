import { useEffect, useState } from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/stores/AuthContext";
import {
  getNotifications,
  getThreads,
  subscribeForumUnreadCount,
} from "@/lib/forum";

export default function TabLayout() {
  const { session } = useAuth();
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

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: "#646F58",
        tabBarInactiveTintColor: "#7D8570",
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E8ECE4",
          borderTopWidth: 1,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2,
        },
        headerStyle: {
          backgroundColor: "#FFFFFF",
        },
        headerTintColor: "#504B3A",
        headerTitleStyle: {
          fontWeight: "700",
          color: "#504B3A",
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
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "home" : "home-outline"}
              size={22}
              color={focused ? "#646F58" : "#7D8570"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="snap"
        options={{
          title: "Snap",
          tabBarLabel: "Snap",
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "camera" : "camera-outline"}
              size={22}
              color={focused ? "#646F58" : "#7D8570"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="pantry"
        options={{
          title: "Pantry",
          tabBarLabel: "Pantry",
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "leaf" : "leaf-outline"}
              size={22}
              color={focused ? "#646F58" : "#7D8570"}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="cookbook"
        options={{
          title: "Cookbook",
          tabBarLabel: "Cookbook",
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "book" : "book-outline"}
              size={22}
              color={focused ? "#646F58" : "#7D8570"}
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
            backgroundColor: "#57E165",
            color: "#504B3A",
            fontSize: 10,
            fontWeight: "800",
          },
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "people" : "people-outline"}
              size={22}
              color={focused ? "#646F58" : "#7D8570"}
            />
          ),
        }}
      />
    </Tabs>
  );
}
