import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, Tabs, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/stores/AuthContext";
import { useTheme } from "@/stores/ThemeContext";
import {
  blockUser,
  deletePost,
  getBlockedUsers,
  getNotifications,
  getThreads,
  reportForumContent,
  shareForumPost,
  togglePostLike,
  unblockUser,
  updatePost,
} from "@/lib/forum";
import { formatChefName } from "@/lib/format";
import { toSafeErrorMessage } from "@/lib/security";
import { supabase } from "@/lib/supabase";
import { getCompanionOption } from "@/lib/companions";
import { AppearanceCard } from "@/components/AppearanceCard";
import { BlockedUsersModal } from "@/components/BlockedUsersModal";
import { EditPostModal } from "@/components/EditPostModal";
import { ThreadCard } from "@/components/ThreadCard";
import { CompanionReaction } from "@/components/CompanionReaction";
import { SystemBackground } from "@/components/SystemBackground";
import type { BlockedUser, ForumNotification, ForumPost } from "@/types/index";
import type { RealtimeChannel } from "@supabase/supabase-js";

const PAGE_SIZE = 30;
type ForumSectionTab = "feed" | "profile";

export default function ForumScreen() {
  const {
    session,
    companion,
    defaultCompanionIconId,
    loading: authLoading,
    signOut,
    deleteAccount,
  } = useAuth();
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<ForumSectionTab>("feed");
  const [threads, setThreads] = useState<ForumPost[]>([]);
  const [notifications, setNotifications] = useState<ForumNotification[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [feedSearch, setFeedSearch] = useState("");
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const likingIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedOnceRef = useRef(false);

  // Edit Own Post Modal state
  const [editingPost, setEditingPost] = useState<ForumPost | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editTag, setEditTag] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const userId = session?.user.id;
  const companionOpt = getCompanionOption(
    companion?.iconId ?? defaultCompanionIconId
  );
  const displayName =
    companion?.name ||
    (session?.user.user_metadata?.display_name as string | undefined) ||
    session?.user.email?.split("@")[0] ||
    "Chef";

  const loadAllForumData = useCallback(
    async (silent = false) => {
      if (!userId) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [fetchedThreads, fetchedBlocked] = await Promise.all([
          getThreads(userId, { limit: PAGE_SIZE, offset: 0 }),
          getBlockedUsers(userId),
        ]);
        setThreads(fetchedThreads);
        setBlockedUsers(fetchedBlocked);
        setHasMore(fetchedThreads.length >= PAGE_SIZE);
        const ownPosts = fetchedThreads.filter((p) => p.author_id === userId);
        const fetchedNotifs = await getNotifications(userId, ownPosts);
        setNotifications(fetchedNotifs);
      } catch (e: unknown) {
        setError(toSafeErrorMessage(e, "Failed to load community."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId]
  );

  const handleLoadMore = useCallback(async () => {
    if (!userId || loadingMore || !hasMore || loading) return;
    setLoadingMore(true);
    try {
      const nextPage = await getThreads(userId, {
        limit: PAGE_SIZE,
        offset: threads.length,
      });
      if (nextPage.length < PAGE_SIZE) {
        setHasMore(false);
      }
      if (nextPage.length > 0) {
        setThreads((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...nextPage.filter((p) => !seen.has(p.id))];
        });
      }
    } catch {
      // non-fatal pagination error
    } finally {
      setLoadingMore(false);
    }
  }, [userId, loadingMore, hasMore, loading, threads.length]);

  useFocusEffect(
    useCallback(() => {
      if (session && userId) {
        const silent = hasLoadedOnceRef.current;
        hasLoadedOnceRef.current = true;
        loadAllForumData(silent);
      }
    }, [session, userId, loadAllForumData])
  );

  useEffect(() => {
    if (!session || !userId) return;

    const scheduleRealtimeRefresh = () => {
      if (realtimeTimerRef.current) {
        clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = setTimeout(() => {
        loadAllForumData(true);
      }, 450);
    };

    const channel = supabase
      .channel("forum_realtime_changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "forum_posts" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "forum_replies" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "forum_likes" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "forum_notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        scheduleRealtimeRefresh
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      if (realtimeTimerRef.current) {
        clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [session, userId, loadAllForumData]);

  // ─── Derived Lists & Stats ──────────────────────────────────────────────────

  const blockedIdSet = useMemo(
    () => new Set(blockedUsers.map((u) => u.blocked_id)),
    [blockedUsers]
  );

  const visibleThreads = useMemo(() => {
    const q = feedSearch.trim().toLowerCase();
    const tagLower = activeTagFilter?.toLowerCase() ?? null;
    return threads.filter((t) => {
      if (blockedIdSet.has(t.author_id)) return false;
      if (tagLower && (t.recipe_tag ?? "").toLowerCase() !== tagLower) {
        return false;
      }
      if (q) {
        const titleHit = t.title.toLowerCase().includes(q);
        const bodyHit = t.body.toLowerCase().includes(q);
        const tagHit = (t.recipe_tag ?? "").toLowerCase().includes(q);
        const authorHit = (t.profiles?.display_name ?? "")
          .toLowerCase()
          .includes(q);
        if (!titleHit && !bodyHit && !tagHit && !authorHit) return false;
      }
      return true;
    });
  }, [threads, blockedIdSet, feedSearch, activeTagFilter]);

  const myPosts = useMemo(
    () => threads.filter((t) => t.author_id === userId),
    [threads, userId]
  );

  const myStats = useMemo(() => {
    let totalLikes = 0;
    let totalComments = 0;
    for (const p of myPosts) {
      totalLikes += p.like_count ?? 0;
      totalComments += p.reply_count ?? 0;
    }
    return {
      postCount: myPosts.length,
      totalLikes,
      totalComments,
    };
  }, [myPosts]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  // ─── Social & Management Handlers ───────────────────────────────────────────

  async function handleToggleLike(post: ForumPost) {
    if (!userId || likingIdsRef.current.has(post.id)) return;
    likingIdsRef.current.add(post.id);
    try {
      const { liked, likeCount } = await togglePostLike(
        post,
        userId,
        displayName
      );
      setThreads((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, liked_by_me: liked, like_count: likeCount }
            : item
        )
      );
    } catch (e: unknown) {
      Alert.alert(
        "Notice",
        toSafeErrorMessage(e, "Could not update like right now.")
      );
    } finally {
      likingIdsRef.current.delete(post.id);
    }
  }

  async function handleShare(post: ForumPost) {
    try {
      await shareForumPost(post, userId, displayName);
    } catch {
      // Share cancelled or unavailable
    }
  }

  function handleBlockAuthor(post: ForumPost) {
    const targetName =
      post.profiles?.display_name ?? `Chef ${post.author_id.slice(0, 6)}`;
    Alert.alert(
      "Block Chef",
      `Block ${targetName}? You will no longer see their posts or comments. You can unblock them anytime from My Profile.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            try {
              await blockUser({
                blockedId: post.author_id,
                displayName: post.profiles?.display_name ?? null,
                avatarUrl: post.profiles?.avatar_url ?? null,
              });
              setBlockedUsers((prev) => [
                {
                  blocked_id: post.author_id,
                  display_name: post.profiles?.display_name ?? null,
                  avatar_url: post.profiles?.avatar_url ?? null,
                  created_at: new Date().toISOString(),
                },
                ...prev.filter((u) => u.blocked_id !== post.author_id),
              ]);
            } catch (e: unknown) {
              Alert.alert(
                "Notice",
                toSafeErrorMessage(e, "Could not block this user right now.")
              );
            }
          },
        },
      ]
    );
  }

  async function handleUnblockUser(blockedId: string) {
    try {
      await unblockUser(blockedId);
      setBlockedUsers((prev) => prev.filter((u) => u.blocked_id !== blockedId));
    } catch (e: unknown) {
      Alert.alert(
        "Notice",
        toSafeErrorMessage(e, "Could not unblock this user right now.")
      );
    }
  }

  function handleOpenEdit(post: ForumPost) {
    setEditingPost(post);
    setEditTitle(post.title);
    setEditBody(post.body);
    setEditTag(post.recipe_tag ?? "");
  }

  async function handleSaveEdit() {
    if (!editingPost || !editTitle.trim() || !editBody.trim()) return;
    setSavingEdit(true);
    try {
      const updated = await updatePost(editingPost.id, {
        title: editTitle,
        body: editBody,
        recipeTag: editTag,
      });
      setThreads((prev) =>
        prev.map((p) =>
          p.id === editingPost.id
            ? {
                ...p,
                title: updated.title,
                body: updated.body,
                recipe_tag: updated.recipe_tag,
                updated_at: updated.updated_at,
              }
            : p
        )
      );
      setEditingPost(null);
    } catch (e: unknown) {
      Alert.alert(
        "Update Failed",
        toSafeErrorMessage(e, "Could not update post.")
      );
    } finally {
      setSavingEdit(false);
    }
  }

  function handleConfirmDelete(post: ForumPost) {
    Alert.alert(
      "Delete Post",
      `Are you sure you want to permanently delete "${post.title}"? This action cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deletePost(post.id);
              setThreads((prev) => prev.filter((p) => p.id !== post.id));
            } catch (e: unknown) {
              Alert.alert(
                "Error",
                toSafeErrorMessage(e, "Failed to delete post.")
              );
            }
          },
        },
      ]
    );
  }

  function handleReportPost(post: ForumPost) {
    Alert.alert(
      "Report Content",
      `Report "${post.title}" for inappropriate, spam, or unsafe content?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Report",
          style: "destructive",
          onPress: async () => {
            try {
              await reportForumContent({
                targetType: "post",
                targetId: post.id,
                reason: "Flagged by community user",
              });
              Alert.alert(
                "Report Submitted",
                "Thank you for helping keep the Putahe community safe. Our moderation system has logged your report."
              );
            } catch (e: unknown) {
              Alert.alert(
                "Notice",
                toSafeErrorMessage(e, "Unable to submit report right now.")
              );
            }
          },
        },
      ]
    );
  }

  function handleConfirmDeleteAccount() {
    Alert.alert(
      "Delete Account & Data",
      "This will permanently delete your account, profile, forum posts, comments, likes, and local saved recipes. This action is irreversible.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Permanently",
          style: "destructive",
          onPress: async () => {
            setDeletingAccount(true);
            try {
              await deleteAccount();
              router.replace("/(auth)/sign-in");
            } catch (e: unknown) {
              setDeletingAccount(false);
              Alert.alert(
                "Deletion Failed",
                toSafeErrorMessage(
                  e,
                  "Could not complete account deletion. Please try again."
                )
              );
            }
          },
        },
      ]
    );
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } catch (e: unknown) {
      Alert.alert("Sign Out Failed", toSafeErrorMessage(e, "Could not sign out."));
    } finally {
      setSigningOut(false);
    }
  }

  function openComposer(presetTag?: string) {
    router.push({
      pathname: "/forum/new",
      params: presetTag ? { presetTag } : undefined,
    });
  }

  if (authLoading) {
    return (
      <>
        <Tabs.Screen options={{ title: "Community", headerRight: undefined }} />
        <SystemBackground>
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#55903B" />
          </View>
        </SystemBackground>
      </>
    );
  }

  if (!session) {
    return (
      <>
        <Tabs.Screen options={{ title: "Community", headerRight: undefined }} />
        <SystemBackground>
          <View style={styles.centerBox}>
            <View style={styles.stateCard}>
              <CompanionReaction
                mood="curious"
                size={105}
                title="Join the Community"
              />
              <View style={styles.guestCtaCol}>
                <Pressable
                  style={styles.guestSignInBtn}
                  onPress={() => router.push("/(auth)/sign-in")}
                >
                  <Text style={styles.guestSignInText}>Sign In</Text>
                </Pressable>
                <Pressable
                  style={styles.guestSignUpBtn}
                  onPress={() => router.push("/(auth)/sign-up")}
                >
                  <Text style={styles.guestSignUpText}>Create Account</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </SystemBackground>
      </>
    );
  }

  return (
    <>
      <Tabs.Screen
        options={{
          title: "Community",
          headerRight: () => (
            <View style={styles.headerRightRow}>
              {/* Separate Dedicated Forums Notification Bell */}
              <Pressable
                onPress={() => router.push("/forum/notifications")}
                style={styles.bellHeaderBtn}
                hitSlop={8}
              >
                <Ionicons
                  name={
                    unreadCount > 0 ? "notifications" : "notifications-outline"
                  }
                  size={20}
                  color="#504B3A"
                />
                {unreadCount > 0 && (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </Text>
                  </View>
                )}
              </Pressable>

              <Pressable
                onPress={handleSignOut}
                disabled={signingOut}
                style={styles.signOutPill}
              >
                <Text style={styles.signOutText}>
                  {signingOut ? "…" : "Sign Out"}
                </Text>
              </Pressable>
            </View>
          ),
        }}
      />

      <SystemBackground>
        <View style={styles.root}>
          {/* Facebook-style Clean Top Sub-Tab Bar: Feed | My Profile */}
          <View style={styles.socialTabBar}>
            <Pressable
              onPress={() => setActiveTab("feed")}
              style={[
                styles.socialTab,
                activeTab === "feed" && styles.socialTabActive,
              ]}
            >
              <Ionicons
                name={activeTab === "feed" ? "newspaper" : "newspaper-outline"}
                size={17}
                color={activeTab === "feed" ? "#55903B" : "#4F6347"}
              />
              <Text
                style={[
                  styles.socialTabText,
                  activeTab === "feed" && styles.socialTabTextActive,
                ]}
              >
                News Feed
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab("profile")}
              style={[
                styles.socialTab,
                activeTab === "profile" && styles.socialTabActive,
              ]}
            >
              <Ionicons
                name={
                  activeTab === "profile"
                    ? "person-circle"
                    : "person-circle-outline"
                }
                size={18}
                color={activeTab === "profile" ? "#55903B" : "#4F6347"}
              />
              <Text
                style={[
                  styles.socialTabText,
                  activeTab === "profile" && styles.socialTabTextActive,
                ]}
              >
                My Profile ({myPosts.length})
              </Text>
            </Pressable>
          </View>

          {/* ─── MODULE 1: FACEBOOK-STYLE NEWS FEED ─────────────────────────── */}
          {activeTab === "feed" && (
            <View style={styles.flexOne}>
              {loading ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator size="large" color="#55903B" />
                </View>
              ) : error ? (
                <View style={styles.centerBox}>
                  <View style={styles.stateCard}>
                    <CompanionReaction
                      mood="sad"
                      size={110}
                      title="Couldn't load community feed"
                      subtitle={error}
                    />
                    <Pressable
                      style={styles.retryBtn}
                      onPress={() => loadAllForumData()}
                    >
                      <Text style={styles.retryBtnText}>Retry</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <FlatList
                  data={visibleThreads}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={styles.feedPadding}
                  showsVerticalScrollIndicator={false}
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshing}
                      tintColor="#55903B"
                      colors={["#55903B", "#7EAF67"]}
                      onRefresh={() => {
                        setRefreshing(true);
                        loadAllForumData(true);
                      }}
                    />
                  }
                  ListHeaderComponent={
                    <View>
                      {/* Feed Search & Tag Filter Bar */}
                      <View style={styles.searchBarRow}>
                        <Ionicons
                          name="search-outline"
                          size={16}
                          color="#646F58"
                        />
                        <TextInput
                          style={styles.searchInput}
                          placeholder="Search posts, dishes, or tags…"
                          placeholderTextColor="#7D8570"
                          value={feedSearch}
                          onChangeText={setFeedSearch}
                          returnKeyType="search"
                        />
                        {feedSearch.length > 0 && (
                          <Pressable
                            onPress={() => setFeedSearch("")}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Clear search"
                          >
                            <Ionicons
                              name="close-circle"
                              size={17}
                              color="#7D8570"
                            />
                          </Pressable>
                        )}
                      </View>

                      {activeTagFilter && (
                        <View style={styles.activeFilterRow}>
                          <View style={styles.activeFilterPill}>
                            <Text style={styles.activeFilterText}>
                              Tag: #{activeTagFilter}
                            </Text>
                            <Pressable
                              onPress={() => setActiveTagFilter(null)}
                              hitSlop={8}
                            >
                              <Ionicons
                                name="close-circle"
                                size={15}
                                color={colors.brand}
                              />
                            </Pressable>
                          </View>
                        </View>
                      )}

                      {/* Facebook-style "What's on your stove?" Composer Card */}
                      <View style={styles.composerCard}>
                        <View style={styles.composerTopRow}>
                          <Pressable
                            onPress={() => setActiveTab("profile")}
                            style={[
                              styles.composerAvatar,
                              {
                                borderColor: companionOpt.accentColor,
                                backgroundColor: companionOpt.badgeBg,
                              },
                            ]}
                          >
                            <Image
                              source={companionOpt.image}
                              style={styles.composerAvatarImg}
                              resizeMode="contain"
                            />
                          </Pressable>

                          <Pressable
                            onPress={() => openComposer()}
                            style={styles.composerInputPill}
                          >
                            <Text
                              style={styles.composerPlaceholder}
                              numberOfLines={1}
                            >
                              What&apos;s cooking today, {displayName}?
                            </Text>
                          </Pressable>
                        </View>

                        <View style={styles.composerDivider} />

                        <View style={styles.composerQuickRow}>
                          <Pressable
                            onPress={() => openComposer("Kitchen Tip")}
                            style={styles.composerQuickBtn}
                          >
                            <Ionicons
                              name="bulb-outline"
                              size={17}
                              color="#55903B"
                            />
                            <Text style={styles.composerQuickText}>
                              Share Tip
                            </Text>
                          </Pressable>

                          <View style={styles.composerVertSep} />

                          <Pressable
                            onPress={() => openComposer("Recipe Question")}
                            style={styles.composerQuickBtn}
                          >
                            <Ionicons
                              name="help-circle-outline"
                              size={17}
                              color="#646F58"
                            />
                            <Text style={styles.composerQuickText}>
                              Ask Chefs
                            </Text>
                          </Pressable>

                          <View style={styles.composerVertSep} />

                          <Pressable
                            onPress={() => openComposer("Filipino Dish")}
                            style={styles.composerQuickBtn}
                          >
                            <Ionicons
                              name="pricetag-outline"
                              size={16}
                              color="#504B3A"
                            />
                            <Text style={styles.composerQuickText}>
                              Tag Dish
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  }
                  ListEmptyComponent={
                    <View style={styles.stateCard}>
                      <CompanionReaction
                        mood="curious"
                        size={100}
                        title="No posts yet"
                      />
                    </View>
                  }
                  renderItem={({ item }) => (
                    <ThreadCard
                      post={item}
                      isOwn={item.author_id === userId}
                      onPress={() =>
                        router.push({
                          pathname: "/forum/[id]",
                          params: { id: item.id },
                        })
                      }
                      onLike={() => handleToggleLike(item)}
                      onComment={() =>
                        router.push({
                          pathname: "/forum/[id]",
                          params: { id: item.id },
                        })
                      }
                      onShare={() => handleShare(item)}
                      onEdit={
                        item.author_id === userId
                          ? () => handleOpenEdit(item)
                          : undefined
                      }
                      onDelete={
                        item.author_id === userId
                          ? () => handleConfirmDelete(item)
                          : undefined
                      }
                      onReport={
                        item.author_id !== userId
                          ? () => handleReportPost(item)
                          : undefined
                      }
                      onBlock={
                        item.author_id !== userId
                          ? () => handleBlockAuthor(item)
                          : undefined
                      }
                      onPressTag={(tag) => setActiveTagFilter(tag)}
                    />
                  )}
                  ListFooterComponent={
                    hasMore && visibleThreads.length > 0 ? (
                      <Pressable
                        onPress={handleLoadMore}
                        disabled={loadingMore}
                        style={styles.loadMoreBtn}
                      >
                        {loadingMore ? (
                          <ActivityIndicator size="small" color="#55903B" />
                        ) : (
                          <Text style={styles.loadMoreText}>
                            Load More Posts
                          </Text>
                        )}
                      </Pressable>
                    ) : undefined
                  }
                />
              )}
            </View>
          )}

          {/* ─── MODULE 2: SOCIAL PROFILE SECTION (MANAGE OWN POSTS) ────────── */}
          {activeTab === "profile" && (
            <View style={styles.flexOne}>
              {loading ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator size="large" color="#55903B" />
                </View>
              ) : error ? (
                <View style={styles.centerBox}>
                  <View style={styles.stateCard}>
                    <CompanionReaction
                      mood="sad"
                      size={110}
                      title="Couldn't load your profile"
                      subtitle={error}
                    />
                    <Pressable
                      style={styles.retryBtn}
                      onPress={() => loadAllForumData()}
                    >
                      <Text style={styles.retryBtnText}>Retry</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <FlatList
              data={myPosts}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.feedPadding}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  tintColor="#55903B"
                  colors={["#55903B", "#7EAF67"]}
                  onRefresh={() => {
                    setRefreshing(true);
                    loadAllForumData(true);
                  }}
                />
              }
              ListHeaderComponent={
                <View>
                  {/* Facebook-style Cover + Overlapping Avatar Profile Card */}
                  <View style={styles.profileCard}>
                    <View style={styles.profileCover}>
                      <View style={styles.profileCoverAccent} />
                      <Pressable
                        onPress={() => router.push("/forum/notifications")}
                        style={styles.coverNotifBtn}
                      >
                        <Ionicons
                          name="notifications-outline"
                          size={16}
                          color="#FFFFFF"
                        />
                        <Text style={styles.coverNotifText}>
                          Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.profileBody}>
                      <View style={styles.profileAvatarRow}>
                        <View
                          style={[
                            styles.profileAvatarFrame,
                            {
                              borderColor: "#FFFFFF",
                              backgroundColor: companionOpt.badgeBg,
                            },
                          ]}
                        >
                          <Image
                            source={companionOpt.image}
                            style={styles.profileAvatarImg}
                            resizeMode="contain"
                          />
                        </View>

                        <View style={styles.profileActionRow}>
                          <Pressable
                            style={styles.profilePrimaryBtn}
                            onPress={() => openComposer()}
                          >
                            <Ionicons name="add" size={17} color="#FFFFFF" />
                            <Text style={styles.profilePrimaryBtnText}>
                              New Post
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() =>
                              router.push("/(auth)/companion-setup")
                            }
                            style={styles.profileSecondaryBtn}
                          >
                            <Ionicons
                              name="color-wand-outline"
                              size={16}
                              color="#504B3A"
                            />
                            <Text style={styles.profileSecondaryBtnText}>
                              Chef
                            </Text>
                          </Pressable>
                        </View>
                      </View>

                      <Text style={styles.profileName}>
                        {formatChefName(displayName)}
                      </Text>

                      {/* Profile Stats Strip */}
                      <View style={styles.statsRow}>
                        <View style={styles.statBox}>
                          <Text style={styles.statValue}>
                            {myStats.postCount}
                          </Text>
                          <Text style={styles.statLabel}>Posts</Text>
                        </View>
                        <View style={styles.statDivider} />
                        <View style={styles.statBox}>
                          <Text style={styles.statValue}>
                            {myStats.totalLikes}
                          </Text>
                          <Text style={styles.statLabel}>Likes</Text>
                        </View>
                        <View style={styles.statDivider} />
                        <View style={styles.statBox}>
                          <Text style={styles.statValue}>
                            {myStats.totalComments}
                          </Text>
                          <Text style={styles.statLabel}>Comments</Text>
                        </View>
                      </View>

                      {/* Theme & UI Layout Changer Module */}
                      <AppearanceCard />

                      {/* Blocked Chefs Safety Control */}
                      <View style={styles.blockedSection}>
                        <Text style={styles.privacyTitle}>
                          Blocked Chefs ({blockedUsers.length})
                        </Text>
                        <Pressable
                          onPress={() => setShowBlockedModal(true)}
                          style={styles.manageBlockedBtn}
                        >
                          <Ionicons
                            name="ban-outline"
                            size={14}
                            color="#2D3B26"
                          />
                          <Text style={styles.manageBlockedBtnText}>
                            Manage
                          </Text>
                        </Pressable>
                      </View>

                      {/* Privacy & Account Data Deletion Controls */}
                      <View style={styles.privacySection}>
                        <Text style={styles.privacyTitle}>Delete Account</Text>
                        <Pressable
                          onPress={handleConfirmDeleteAccount}
                          disabled={deletingAccount}
                          style={styles.deleteAccountBtn}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={14}
                            color="#B91C1C"
                          />
                          <Text style={styles.deleteAccountBtnText}>
                            {deletingAccount ? "Deleting…" : "Delete"}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>

                  <Text style={styles.postsHeading}>Your Posts</Text>
                </View>
              }
              ListEmptyComponent={
                <View style={styles.stateCard}>
                  <CompanionReaction
                    mood="curious"
                    size={100}
                    title="No posts yet"
                  />
                </View>
              }
              renderItem={({ item }) => (
                <ThreadCard
                  post={item}
                  isOwn
                  onPress={() =>
                    router.push({
                      pathname: "/forum/[id]",
                      params: { id: item.id },
                    })
                  }
                  onLike={() => handleToggleLike(item)}
                  onComment={() =>
                    router.push({
                      pathname: "/forum/[id]",
                      params: { id: item.id },
                    })
                  }
                  onShare={() => handleShare(item)}
                  onEdit={() => handleOpenEdit(item)}
                  onDelete={() => handleConfirmDelete(item)}
                />
              )}
            />
              )}
            </View>
          )}
        </View>

        <EditPostModal
          visible={Boolean(editingPost)}
          title={editTitle}
          body={editBody}
          tag={editTag}
          saving={savingEdit}
          onChangeTitle={setEditTitle}
          onChangeBody={setEditBody}
          onChangeTag={setEditTag}
          onClose={() => setEditingPost(null)}
          onSave={handleSaveEdit}
        />

        <BlockedUsersModal
          visible={showBlockedModal}
          blockedUsers={blockedUsers}
          onUnblock={handleUnblockUser}
          onClose={() => setShowBlockedModal(false)}
        />
      </SystemBackground>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  searchBarRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#C8DCBE",
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 42,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: "#2D3B26",
  },
  activeFilterRow: {
    flexDirection: "row",
    marginBottom: 10,
  },
  activeFilterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#E4F4E1",
    borderColor: "#A5C695",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  activeFilterText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2D3B26",
  },
  loadMoreBtn: {
    marginTop: 6,
    marginBottom: 16,
    height: 44,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#C8DCBE",
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#55903B",
  },
  blockedSection: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F3FAF1",
    borderWidth: 1,
    borderColor: "#C8DCBE",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
    gap: 10,
  },
  manageBlockedBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#C8DCBE",
  },
  manageBlockedBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2D3B26",
  },
  guestCtaCol: {
    width: "100%",
    gap: 10,
    marginTop: 18,
  },
  guestSignInBtn: {
    width: "100%",
    height: 48,
    borderRadius: 999,
    backgroundColor: "#55903B",
    borderWidth: 1,
    borderColor: "#477A31",
    alignItems: "center",
    justifyContent: "center",
  },
  guestSignInText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  guestSignUpBtn: {
    width: "100%",
    height: 46,
    borderRadius: 999,
    backgroundColor: "#E4F4E1",
    borderWidth: 1,
    borderColor: "#A5C695",
    alignItems: "center",
    justifyContent: "center",
  },
  guestSignUpText: {
    color: "#2D3B26",
    fontSize: 14,
    fontWeight: "700",
  },
  headerRightRow: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 12,
    gap: 10,
  },
  bellHeaderBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#E4F4E1",
    borderWidth: 1,
    borderColor: "#C8DCBE",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  bellBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#55903B",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  bellBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  signOutPill: {
    backgroundColor: "#F3F6F1",
    borderWidth: 1,
    borderColor: "#DCE4D8",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  signOutText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#646F58",
  },
  socialTabBar: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E4EAE0",
  },
  socialTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    gap: 6,
    borderBottomWidth: 2.5,
    borderBottomColor: "transparent",
  },
  socialTabActive: {
    borderBottomColor: "#55903B",
  },
  socialTabText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#4F6347",
  },
  socialTabTextActive: {
    color: "#2D3B26",
    fontWeight: "800",
  },
  feedPadding: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 32,
  },
  notifAlertStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E4F4E1",
    borderWidth: 1,
    borderColor: "#A5C695",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    gap: 10,
  },
  notifAlertIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#55903B",
    alignItems: "center",
    justifyContent: "center",
  },
  notifAlertTextCol: {
    flex: 1,
  },
  notifAlertTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#504B3A",
  },
  notifAlertSub: {
    fontSize: 12,
    color: "#646F58",
    marginTop: 1,
  },
  composerCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5EBE2",
    marginBottom: 12,
    elevation: 2,
    shadowColor: "#504B3A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    overflow: "hidden",
  },
  composerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  composerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  composerAvatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 18,
  },
  composerInputPill: {
    flex: 1,
    backgroundColor: "#F3F6F1",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: "#E4EAE0",
  },
  composerPlaceholder: {
    fontSize: 14,
    color: "#646F58",
    fontWeight: "500",
  },
  composerDivider: {
    height: 1,
    backgroundColor: "#EEF2EB",
    marginHorizontal: 14,
  },
  composerQuickRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  composerQuickBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    gap: 5,
  },
  composerQuickText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#504B3A",
  },
  composerVertSep: {
    width: 1,
    height: 18,
    backgroundColor: "#E6ECE2",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  stateCard: {
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    width: "100%",
    borderWidth: 1,
    borderColor: "#E2EAE0",
  },
  retryBtn: {
    marginTop: 14,
    backgroundColor: "#55903B",
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  profileCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E5EBE2",
    marginBottom: 14,
    overflow: "hidden",
    elevation: 2,
  },
  profileCover: {
    height: 86,
    backgroundColor: "#55903B",
    position: "relative",
    justifyContent: "flex-start",
    alignItems: "flex-end",
    padding: 12,
  },
  profileCoverAccent: {
    position: "absolute",
    left: -30,
    bottom: -40,
    width: 180,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#A5C695",
    opacity: 0.3,
  },
  coverNotifBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(80, 75, 58, 0.72)",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 5,
  },
  coverNotifText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  profileBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  profileAvatarRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: -36,
    marginBottom: 10,
  },
  profileAvatarFrame: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    overflow: "hidden",
  },
  profileAvatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 34,
  },
  profileActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 4,
  },
  profilePrimaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#55903B",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    gap: 4,
  },
  profilePrimaryBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  profileSecondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F2F5EF",
    borderWidth: 1,
    borderColor: "#DCE4D8",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    gap: 4,
  },
  profileSecondaryBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#504B3A",
  },
  profileName: {
    fontSize: 20,
    fontWeight: "800",
    color: "#504B3A",
  },
  profileBio: {
    fontSize: 13,
    color: "#7D8570",
    marginTop: 2,
    fontWeight: "500",
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F6F8F4",
    borderRadius: 14,
    paddingVertical: 11,
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#E6ECE2",
  },
  statBox: {
    flex: 1,
    alignItems: "center",
  },
  statValue: {
    fontSize: 17,
    fontWeight: "800",
    color: "#504B3A",
  },
  statLabel: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#7D8570",
    marginTop: 1,
  },
  statDivider: {
    width: 1,
    height: 26,
    backgroundColor: "#DCE4D8",
  },
  privacySection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#EEF2EB",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  privacyTextCol: {
    flex: 1,
  },
  privacyTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#504B3A",
  },
  privacySubtitle: {
    fontSize: 11,
    color: "#7D8570",
    marginTop: 1,
  },
  deleteAccountBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 4,
  },
  deleteAccountBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#B91C1C",
  },
  postsHeading: {
    fontSize: 15,
    fontWeight: "800",
    color: "#504B3A",
    marginBottom: 8,
    marginLeft: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(80, 75, 58, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: "#DCE4D8",
    elevation: 8,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#504B3A",
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#646F58",
    marginBottom: 5,
    marginTop: 8,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: "#DCE2D5",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: "#504B3A",
    backgroundColor: "#F7F8F5",
  },
  modalTextarea: {
    minHeight: 100,
    textAlignVertical: "top",
  },
  modalFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 18,
  },
  cancelModalBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#F3F5F0",
  },
  cancelModalText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#646F58",
  },
  saveModalBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#57E165",
  },
  saveModalText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#504B3A",
  },
});
