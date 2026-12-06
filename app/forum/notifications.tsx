import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/stores/AuthContext";
import { useTheme } from "@/stores/ThemeContext";
import {
  clearAllNotifications,
  emitForumUnreadCount,
  getNotifications,
  getOwnPostSummaries,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/forum";
import { getCompanionOption } from "@/lib/companions";
import { formatRelativeTime, getFallbackAvatarId } from "@/lib/format";
import { toSafeErrorMessage } from "@/lib/security";
import { supabase } from "@/lib/supabase";
import { CompanionReaction } from "@/components/CompanionReaction";
import { SystemBackground } from "@/components/SystemBackground";
import type { ForumNotification, ForumNotificationType } from "@/types/index";
import type { RealtimeChannel } from "@supabase/supabase-js";

type NotifFilter = "all" | "unread" | ForumNotificationType;

const FILTER_OPTIONS: { key: NotifFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "like", label: "Likes" },
  { key: "comment", label: "Comments" },
  { key: "share", label: "Shares" },
];

export default function ForumNotificationsScreen() {
  const { session, companion, defaultCompanionIconId } = useAuth();
  const { colors } = useTheme();
  const userId = session?.user.id;

  const [notifications, setNotifications] = useState<ForumNotification[]>([]);
  const [filter, setFilter] = useState<NotifFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const openingRef = useRef(false);

  const loadNotifications = useCallback(
    async (silent = false) => {
      if (!userId) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const ownPosts = await getOwnPostSummaries(userId);
        const fetched = await getNotifications(userId, ownPosts);
        setNotifications(fetched);
      } catch (e: unknown) {
        setError(toSafeErrorMessage(e, "Failed to load notifications."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!userId) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const ownPosts = await getOwnPostSummaries(userId);
        const fetched = await getNotifications(userId, ownPosts);
        if (!cancelled) {
          setNotifications(fetched);
          setError(null);
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(toSafeErrorMessage(e, "Failed to load notifications."));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();

    if (!userId) {
      return () => {
        cancelled = true;
      };
    }

    const channel = supabase
      .channel(`forum_notifications_live_${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "forum_notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        () => loadNotifications(true)
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "forum_replies" },
        () => loadNotifications(true)
      )
      .subscribe();

    channelRef.current = channel;
    return () => {
      cancelled = true;
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [userId, loadNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (filter === "all") return notifications;
    if (filter === "unread") return notifications.filter((n) => !n.is_read);
    return notifications.filter((n) => n.type === filter);
  }, [notifications, filter]);

  const listData = useMemo(() => {
    const newItems = filteredNotifications.filter((n) => !n.is_read);
    const earlierItems = filteredNotifications.filter((n) => n.is_read);
    const rows: (
      | { kind: "section"; id: string; title: string }
      | { kind: "item"; id: string; data: ForumNotification }
    )[] = [];

    if (newItems.length > 0) {
      rows.push({ kind: "section", id: "sec-new", title: "New" });
      for (const n of newItems) {
        rows.push({ kind: "item", id: n.id, data: n });
      }
    }
    if (earlierItems.length > 0) {
      rows.push({ kind: "section", id: "sec-earlier", title: "Earlier" });
      for (const n of earlierItems) {
        rows.push({ kind: "item", id: n.id, data: n });
      }
    }
    return rows;
  }, [filteredNotifications]);

  async function handleOpenNotification(item: ForumNotification) {
    if (openingRef.current) return;
    openingRef.current = true;
    try {
      if (userId && !item.is_read) {
        await markNotificationRead(item, userId).catch(() => {});
        setNotifications((prev) => {
          const next = prev.map((n) =>
            n.id === item.id ? { ...n, is_read: true } : n
          );
          emitForumUnreadCount(next.filter((n) => !n.is_read).length);
          return next;
        });
      }
      if (!item.post_id) {
        Alert.alert("Unavailable", "This post is no longer available.");
        return;
      }
      router.push({
        pathname: "/forum/[id]",
        params:
          item.type === "comment"
            ? { id: item.post_id, focus: "comments" }
            : { id: item.post_id },
      });
    } finally {
      setTimeout(() => {
        openingRef.current = false;
      }, 350);
    }
  }

  async function handleMarkAllRead() {
    if (!userId || unreadCount === 0) return;
    try {
      await markAllNotificationsRead(userId, notifications);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (e: unknown) {
      Alert.alert(
        "Notice",
        toSafeErrorMessage(e, "Could not mark notifications as read.")
      );
    }
  }

  function handleClearAll() {
    if (!userId || notifications.length === 0) return;
    Alert.alert(
      "Clear Forum Notifications",
      "Are you sure you want to clear all community notifications?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            try {
              await clearAllNotifications(userId);
              setNotifications([]);
            } catch (e: unknown) {
              Alert.alert(
                "Error",
                toSafeErrorMessage(e, "Could not clear notifications right now.")
              );
            }
          },
        },
      ]
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Notifications",
          headerBackTitle: "Community",
          headerShown: true,
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.textPrimary,
          headerTitleStyle: { color: colors.textPrimary, fontWeight: "800" },
          headerShadowVisible: false,
          headerRight: () => (
            <View style={styles.headerActions}>
              {unreadCount > 0 && (
                <Pressable
                  onPress={handleMarkAllRead}
                  style={styles.headerActionBtn}
                  hitSlop={6}
                >
                  <Ionicons
                    name="checkmark-done-outline"
                    size={16}
                    color="#504B3A"
                  />
                  <Text style={styles.headerActionText}>Mark read</Text>
                </Pressable>
              )}
              {notifications.length > 0 && (
                <Pressable
                  onPress={handleClearAll}
                  style={styles.headerClearBtn}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Clear all notifications"
                >
                  <Ionicons name="trash-outline" size={16} color="#646F58" />
                </Pressable>
              )}
            </View>
          ),
        }}
      />

      <SystemBackground>
        <View style={styles.root}>
          {/* Filter Pills Row */}
          <View style={styles.filterBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterScroll}
            >
              {FILTER_OPTIONS.map((opt) => {
                const active = filter === opt.key;
                const showCount = opt.key === "unread" && unreadCount > 0;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setFilter(opt.key)}
                    style={[
                      styles.filterChip,
                      active && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {opt.label}
                      {showCount ? ` (${unreadCount})` : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color="#55903B" />
            </View>
          ) : error ? (
            <View style={styles.centerBox}>
              <View style={styles.emptyCard}>
                <CompanionReaction
                  mood="sad"
                  size={115}
                  title="Couldn't load notifications"
                  subtitle={error}
                />
                <Pressable
                  style={styles.retryBtn}
                  onPress={() => loadNotifications()}
                >
                  <Text style={styles.retryBtnText}>Retry</Text>
                </Pressable>
              </View>
            </View>
          ) : listData.length === 0 ? (
            <View style={styles.centerBox}>
              <View style={styles.emptyCard}>
                <CompanionReaction
                  mood="happy"
                  size={115}
                  title={
                    filter === "unread"
                      ? "No unread notifications"
                      : "All caught up!"
                  }
                  subtitle="When fellow chefs like, comment on, or share your forum posts, you'll see alerts right here."
                />
              </View>
            </View>
          ) : (
            <FlatList
              data={listData}
              keyExtractor={(row) => row.id}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  tintColor="#55903B"
                  colors={["#55903B", "#7EAF67"]}
                  onRefresh={() => {
                    setRefreshing(true);
                    loadNotifications(true);
                  }}
                />
              }
              renderItem={({ item }) => {
                if (item.kind === "section") {
                  return (
                    <Text style={styles.sectionTitle}>{item.title}</Text>
                  );
                }

                const notif = item.data;
                const isSelf = notif.actor_id === userId;
                const avatarOpt = getCompanionOption(
                  isSelf
                    ? companion?.iconId ?? defaultCompanionIconId
                    : getFallbackAvatarId(notif.actor_id)
                );

                const badgeConfig =
                  notif.type === "like"
                    ? {
                        icon: "thumbs-up" as const,
                        bg: "#55903B",
                        color: "#FFFFFF",
                        verb: "liked your post",
                      }
                    : notif.type === "comment"
                      ? {
                          icon: "chatbubble" as const,
                          bg: "#7EAF67",
                          color: "#FFFFFF",
                          verb: "commented on",
                        }
                      : notif.type === "share"
                        ? {
                            icon: "arrow-redo" as const,
                            bg: "#2D3B26",
                            color: "#FFFFFF",
                            verb: "shared your post",
                          }
                        : {
                            icon: "sparkles" as const,
                            bg: "#55903B",
                            color: "#FFFFFF",
                            verb: "published",
                          };

                return (
                  <Pressable
                    onPress={() => handleOpenNotification(notif)}
                    style={[
                      styles.notifRow,
                      !notif.is_read && styles.notifRowUnread,
                    ]}
                  >
                    {/* Avatar + Reaction Badge Overlay (Facebook-style) */}
                    <View style={styles.avatarWrap}>
                      <View
                        style={[
                          styles.avatarCircle,
                          {
                            borderColor: avatarOpt.accentColor,
                            backgroundColor: avatarOpt.badgeBg,
                          },
                        ]}
                      >
                        <Image
                          source={avatarOpt.image}
                          style={styles.avatarImg}
                          resizeMode="contain"
                        />
                      </View>
                      <View
                        style={[
                          styles.reactionOverlay,
                          { backgroundColor: badgeConfig.bg },
                        ]}
                      >
                        <Ionicons
                          name={badgeConfig.icon}
                          size={11}
                          color={badgeConfig.color}
                        />
                      </View>
                    </View>

                    {/* Notification Body */}
                    <View style={styles.bodyCol}>
                      <Text style={styles.headline} numberOfLines={3}>
                        <Text style={styles.actorName}>{notif.actor_name}</Text>{" "}
                        {badgeConfig.verb}{" "}
                        <Text style={styles.postTitle}>
                          &ldquo;{notif.post_title}&rdquo;
                        </Text>
                      </Text>

                      {notif.preview && notif.type === "comment" ? (
                        <Text style={styles.commentPreview} numberOfLines={2}>
                          &ldquo;{notif.preview}&rdquo;
                        </Text>
                      ) : null}

                      <Text
                        style={[
                          styles.timestamp,
                          !notif.is_read && styles.timestampUnread,
                        ]}
                      >
                        {formatRelativeTime(notif.created_at)}
                      </Text>
                    </View>

                    {/* Unread Dot */}
                    {!notif.is_read && <View style={styles.unreadDot} />}
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      </SystemBackground>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginRight: 6,
  },
  headerActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EDF5EC",
    borderWidth: 1,
    borderColor: "#D4E3D1",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 4,
  },
  headerActionText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#504B3A",
  },
  headerClearBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F3F6F1",
    alignItems: "center",
    justifyContent: "center",
  },
  filterBar: {
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "#E4EAE0",
    paddingVertical: 10,
  },
  filterScroll: {
    paddingHorizontal: 14,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#F2F5EF",
    borderWidth: 1,
    borderColor: "#E0E6DC",
  },
  filterChipActive: {
    backgroundColor: "#55903B",
    borderColor: "#477A31",
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#4F6347",
  },
  filterChipTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  emptyCard: {
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    width: "100%",
    borderWidth: 1,
    borderColor: "#E2EAE0",
  },
  retryBtn: {
    marginTop: 14,
    backgroundColor: "#55903B",
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13.5,
  },
  listContent: {
    paddingBottom: 32,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#504B3A",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  notifRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2EB",
    gap: 12,
  },
  notifRowUnread: {
    backgroundColor: "#E4F4E1",
  },
  avatarWrap: {
    position: "relative",
    width: 54,
    height: 54,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    padding: 3,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 22,
  },
  reactionOverlay: {
    position: "absolute",
    right: -1,
    bottom: -1,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  bodyCol: {
    flex: 1,
  },
  headline: {
    fontSize: 14,
    color: "#504B3A",
    lineHeight: 19,
  },
  actorName: {
    fontWeight: "800",
    color: "#504B3A",
  },
  postTitle: {
    fontWeight: "700",
    color: "#504B3A",
  },
  commentPreview: {
    fontSize: 12.5,
    color: "#646F58",
    marginTop: 3,
    fontStyle: "italic",
  },
  timestamp: {
    fontSize: 12,
    color: "#7D8570",
    fontWeight: "600",
    marginTop: 4,
  },
  timestampUnread: {
    color: "#55903B",
    fontWeight: "700",
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#55903B",
    borderWidth: 1.5,
    borderColor: "#7EAF67",
  },
});
