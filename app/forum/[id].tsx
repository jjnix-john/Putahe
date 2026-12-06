import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/stores/AuthContext";
import {
  blockUser,
  getBlockedUsers,
  getThreadById,
  getReplies,
  createReply,
  deletePost,
  deleteReply,
  reportForumContent,
  togglePostLike,
  shareForumPost,
  updatePost,
} from "@/lib/forum";
import { getCompanionOption } from "@/lib/companions";
import { formatRelativeTime, getFallbackAvatarId } from "@/lib/format";
import { toSafeErrorMessage } from "@/lib/security";
import { EditPostModal } from "@/components/EditPostModal";
import { ReplyCard } from "@/components/ReplyCard";
import { SystemBackground } from "@/components/SystemBackground";
import type { ForumPost, ForumReply } from "@/types/index";

export default function ThreadDetailScreen() {
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const { session, companion, defaultCompanionIconId } = useAuth();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<ForumReply>>(null);
  const commentInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const likingRef = useRef(false);

  const [post, setPost] = useState<ForumPost | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [loadingPost, setLoadingPost] = useState(true);
  const [replyBody, setReplyBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit own post modal state
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editTag, setEditTag] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const userId = session?.user.id;
  const currentUserAvatar = getCompanionOption(
    companion?.iconId ?? defaultCompanionIconId
  );
  const actorName =
    companion?.name ||
    (session?.user.user_metadata?.display_name as string | undefined) ||
    session?.user.email?.split("@")[0] ||
    "Chef";

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    (async () => {
      try {
        const [fetchedPost, fetchedReplies, blockedList] = await Promise.all([
          getThreadById(id, userId),
          getReplies(id),
          userId ? getBlockedUsers(userId) : Promise.resolve([]),
        ]);
        if (!cancelled) {
          const blockedSet = new Set(blockedList.map((b) => b.blocked_id));
          setBlockedIds(blockedSet);
          setPost(fetchedPost);
          setReplies(fetchedReplies);
          if (focus === "comments" && fetchedReplies.length > 0) {
            setTimeout(() => {
              listRef.current?.scrollToEnd({ animated: true });
            }, 250);
          }
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(toSafeErrorMessage(e, "Failed to load post."));
        }
      } finally {
        if (!cancelled) {
          setLoadingPost(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, userId, focus]);

  async function handleToggleLike() {
    if (!post || !userId || likingRef.current) return;
    likingRef.current = true;
    try {
      const { liked, likeCount } = await togglePostLike(post, userId, actorName);
      setPost((prev) =>
        prev
          ? { ...prev, liked_by_me: liked, like_count: likeCount }
          : prev
      );
    } catch (e: unknown) {
      setError(toSafeErrorMessage(e, "Could not update like right now."));
    } finally {
      likingRef.current = false;
    }
  }

  async function handleShare() {
    if (!post) return;
    try {
      await shareForumPost(post, userId, actorName);
    } catch {
      // Share cancelled or unavailable
    }
  }

  function handleOpenEdit() {
    if (!post) return;
    setEditTitle(post.title);
    setEditBody(post.body);
    setEditTag(post.recipe_tag ?? "");
    setEditing(true);
  }

  async function handleSaveEdit() {
    if (!post || !editTitle.trim() || !editBody.trim()) return;
    setSavingEdit(true);
    try {
      const updated = await updatePost(post.id, {
        title: editTitle,
        body: editBody,
        recipeTag: editTag,
      });
      setPost((prev) =>
        prev
          ? {
              ...prev,
              title: updated.title,
              body: updated.body,
              recipe_tag: updated.recipe_tag,
              updated_at: updated.updated_at,
            }
          : prev
      );
      setEditing(false);
    } catch (e: unknown) {
      setError(toSafeErrorMessage(e, "Failed to update post."));
    } finally {
      setSavingEdit(false);
    }
  }

  function handleDeletePost() {
    if (!post) return;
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
              router.back();
            } catch (e: unknown) {
              setError(toSafeErrorMessage(e, "Failed to delete post."));
            }
          },
        },
      ]
    );
  }

  function handleReportPost() {
    if (!post) return;
    Alert.alert(
      "Report Post",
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
                "Thank you. Your report has been logged for moderation."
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

  async function handleSubmitReply() {
    if (!replyBody.trim() || !id) return;
    setSubmitting(true);
    try {
      const newReply = await createReply(
        id,
        replyBody,
        post ? { authorId: post.author_id, title: post.title } : undefined
      );
      setReplies((prev) => [...prev, newReply]);
      setPost((prev) =>
        prev ? { ...prev, reply_count: (prev.reply_count ?? 0) + 1 } : prev
      );
      setReplyBody("");
    } catch (e: unknown) {
      setError(toSafeErrorMessage(e, "Failed to post comment."));
    } finally {
      setSubmitting(false);
    }
  }

  function handleDeleteReply(replyId: string) {
    Alert.alert(
      "Delete Comment",
      "Are you sure you want to permanently delete this comment?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteReply(replyId);
              setReplies((prev) => prev.filter((r) => r.id !== replyId));
              setPost((prev) =>
                prev
                  ? {
                      ...prev,
                      reply_count: Math.max(0, (prev.reply_count ?? 1) - 1),
                    }
                  : prev
              );
            } catch (e: unknown) {
              setError(toSafeErrorMessage(e, "Failed to delete comment."));
            }
          },
        },
      ]
    );
  }

  function handleReportReply(replyId: string) {
    Alert.alert(
      "Report Comment",
      "Report this comment for inappropriate, spam, or unsafe content?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Report",
          style: "destructive",
          onPress: async () => {
            try {
              await reportForumContent({
                targetType: "reply",
                targetId: replyId,
                reason: "Flagged by community user",
              });
              Alert.alert(
                "Report Submitted",
                "Thank you. Your report has been logged for moderation."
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

  function handleBlockUser(
    targetUserId: string,
    targetName: string,
    avatarUrl?: string | null,
    navigateBack = false
  ) {
    Alert.alert(
      "Block Chef",
      `Block ${targetName}? Their posts and comments will be hidden from you.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            try {
              await blockUser({
                blockedId: targetUserId,
                displayName: targetName,
                avatarUrl: avatarUrl ?? null,
              });
              setBlockedIds((prev) => new Set([...prev, targetUserId]));
              if (navigateBack) {
                router.back();
              }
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

  if (loadingPost) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Post",
            headerShown: true,
            headerStyle: { backgroundColor: "#FFFFFF" },
            headerTintColor: "#504B3A",
            headerTitleStyle: { color: "#504B3A", fontWeight: "800" },
            headerShadowVisible: false,
          }}
        />
        <SystemBackground>
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#55903B" />
          </View>
        </SystemBackground>
      </>
    );
  }

  if (!post) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Post",
            headerShown: true,
            headerStyle: { backgroundColor: "#FFFFFF" },
            headerTintColor: "#504B3A",
            headerTitleStyle: { color: "#504B3A", fontWeight: "800" },
            headerShadowVisible: false,
          }}
        />
        <SystemBackground>
          <View style={styles.centerBox}>
            <View style={styles.notFoundCard}>
              <Text style={styles.notFoundText}>Post not found.</Text>
              <Pressable
                style={styles.goBackBtn}
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace("/(tabs)/forum")
                }
              >
                <Text style={styles.goBackBtnText}>Go Back</Text>
              </Pressable>
            </View>
          </View>
        </SystemBackground>
      </>
    );
  }

  const isPostOwner = userId === post.author_id;
  const authorName =
    post.profiles?.display_name ?? `Chef ${post.author_id.slice(0, 6)}`;
  const authorAvatar = getCompanionOption(
    post.profiles?.avatar_url || getFallbackAvatarId(post.author_id)
  );
  const liked = Boolean(post.liked_by_me);
  const likeCount = post.like_count ?? 0;

  return (
    <>
      <Stack.Screen
        options={{
          title: `${authorName}'s Post`,
          headerBackTitle: "Feed",
          headerShown: true,
          headerStyle: { backgroundColor: "#FFFFFF" },
          headerTintColor: "#504B3A",
          headerTitleStyle: { color: "#504B3A", fontWeight: "800" },
          headerShadowVisible: false,
        }}
      />
      <SystemBackground>
        <KeyboardAvoidingView
          style={styles.flexOne}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 44 : 0}
        >
          <FlatList
            ref={listRef}
            data={replies}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View style={styles.headerBlock}>
                {/* Facebook-style Post Card */}
                <View style={styles.postCard}>
                  <View style={styles.postHeaderRow}>
                    <View style={styles.authorLeft}>
                      <View
                        style={[
                          styles.avatarCircle,
                          {
                            borderColor: authorAvatar.accentColor,
                            backgroundColor: authorAvatar.badgeBg,
                          },
                        ]}
                      >
                        <Image
                          source={authorAvatar.image}
                          style={styles.avatarImg}
                          resizeMode="contain"
                        />
                      </View>
                      <View style={styles.authorMetaCol}>
                        <View style={styles.nameRow}>
                          <Text style={styles.authorName}>{authorName}</Text>
                          {isPostOwner && (
                            <View style={styles.ownerBadge}>
                              <Text style={styles.ownerBadgeText}>Author</Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.timeMetaRow}>
                          <Text style={styles.timeText}>
                            {formatRelativeTime(post.created_at)}
                            {post.updated_at ? " · Edited" : ""} ·{" "}
                          </Text>
                          <Ionicons name="earth" size={12} color="#7D8570" />
                        </View>
                      </View>
                    </View>

                    {isPostOwner ? (
                      <View style={styles.ownerBtns}>
                        <Pressable
                          onPress={handleOpenEdit}
                          style={styles.subtleIconBtn}
                          hitSlop={6}
                        >
                          <Ionicons
                            name="create-outline"
                            size={17}
                            color="#646F58"
                          />
                        </Pressable>
                        <Pressable
                          onPress={handleDeletePost}
                          style={styles.subtleIconBtn}
                          hitSlop={6}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={17}
                            color="#B91C1C"
                          />
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.ownerBtns}>
                        <Pressable
                          onPress={handleReportPost}
                          style={styles.subtleIconBtn}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Report post"
                        >
                          <Ionicons
                            name="flag-outline"
                            size={16}
                            color="#7D8570"
                          />
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            handleBlockUser(
                              post.author_id,
                              post.profiles?.display_name ??
                                `Chef ${post.author_id.slice(0, 6)}`,
                              post.profiles?.avatar_url,
                              true
                            )
                          }
                          style={styles.subtleIconBtn}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Block author"
                        >
                          <Ionicons
                            name="ban-outline"
                            size={16}
                            color="#7D8570"
                          />
                        </Pressable>
                      </View>
                    )}
                  </View>

                  <View style={styles.postBodyWrap}>
                    <Text style={styles.postTitle}>{post.title}</Text>
                    <Text style={styles.postBody}>{post.body}</Text>

                    {post.recipe_tag ? (
                      <View style={styles.tagPill}>
                        <Ionicons
                          name="restaurant-outline"
                          size={12}
                          color="#55903B"
                        />
                        <Text style={styles.tagText}>#{post.recipe_tag}</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Engagement Summary Bar */}
                  {(likeCount > 0 || replies.length > 0) && (
                    <View style={styles.engagementRow}>
                      <View style={styles.reactionsSummary}>
                        {likeCount > 0 && (
                          <>
                            <View style={styles.reactionBubble}>
                              <Ionicons
                                name="thumbs-up"
                                size={10}
                                color="#FFFFFF"
                              />
                            </View>
                            <Text style={styles.engagementText}>
                              {liked && likeCount > 1
                                ? `You and ${likeCount - 1} ${likeCount - 1 === 1 ? "other" : "others"}`
                                : liked
                                  ? "You"
                                  : `${likeCount}`}
                            </Text>
                          </>
                        )}
                      </View>
                      <Text style={styles.engagementText}>
                        {replies.length}{" "}
                        {replies.length === 1 ? "comment" : "comments"}
                      </Text>
                    </View>
                  )}

                  <View style={styles.divider} />

                  {/* Flat 3-Column Social Action Bar */}
                  <View style={styles.socialBar}>
                    <Pressable
                      onPress={handleToggleLike}
                      style={styles.socialBtn}
                    >
                      <Ionicons
                        name={liked ? "thumbs-up" : "thumbs-up-outline"}
                        size={19}
                        color={liked ? "#55903B" : "#4F6347"}
                      />
                      <Text
                        style={[
                          styles.socialBtnText,
                          liked && styles.socialBtnTextLiked,
                        ]}
                      >
                        Like
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => commentInputRef.current?.focus()}
                      style={styles.socialBtn}
                    >
                      <Ionicons
                        name="chatbubble-outline"
                        size={18}
                        color="#646F58"
                      />
                      <Text style={styles.socialBtnText}>Comment</Text>
                    </Pressable>

                    <Pressable onPress={handleShare} style={styles.socialBtn}>
                      <Ionicons
                        name="arrow-redo-outline"
                        size={19}
                        color="#646F58"
                      />
                      <Text style={styles.socialBtnText}>Share</Text>
                    </Pressable>
                  </View>
                </View>

                {error && (
                  <View style={styles.errorBanner}>
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}

                <Text style={styles.commentsHeading}>
                  {replies.length === 0
                    ? "Be the first to comment"
                    : `Comments (${replies.length})`}
                </Text>
              </View>
            }
            renderItem={({ item }) =>
              blockedIds.has(item.author_id) ? null : (
                <ReplyCard
                  reply={item}
                  isOwn={userId === item.author_id}
                  isPostAuthor={item.author_id === post.author_id}
                  onDelete={() => handleDeleteReply(item.id)}
                  onReport={
                    userId !== item.author_id
                      ? () => handleReportReply(item.id)
                      : undefined
                  }
                  onBlock={
                    userId !== item.author_id
                      ? () =>
                          handleBlockUser(
                            item.author_id,
                            item.profiles?.display_name ??
                              `Chef ${item.author_id.slice(0, 6)}`,
                            item.profiles?.avatar_url
                          )
                      : undefined
                  }
                />
              )
            }
          />

          {/* Facebook-style Bottom Comment Composer */}
          <View
            style={[
              styles.composerBar,
              { paddingBottom: Math.max(10, insets.bottom) },
            ]}
          >
            <View
              style={[
                styles.composerAvatar,
                {
                  borderColor: currentUserAvatar.accentColor,
                  backgroundColor: currentUserAvatar.badgeBg,
                },
              ]}
            >
              <Image
                source={currentUserAvatar.image}
                style={styles.composerAvatarImg}
                resizeMode="contain"
              />
            </View>
            <TextInput
              ref={commentInputRef}
              style={styles.commentInput}
              placeholder="Write a comment…"
              placeholderTextColor="#7D8570"
              value={replyBody}
              onChangeText={setReplyBody}
              multiline
              maxLength={1000}
            />
            <Pressable
              style={[
                styles.sendBtn,
                (!replyBody.trim() || submitting) && styles.sendBtnDisabled,
              ]}
              onPress={handleSubmitReply}
              disabled={submitting || !replyBody.trim()}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Ionicons name="send" size={17} color="#FFFFFF" />
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>

        <EditPostModal
          visible={editing}
          title={editTitle}
          body={editBody}
          tag={editTag}
          saving={savingEdit}
          onChangeTitle={setEditTitle}
          onChangeBody={setEditBody}
          onChangeTag={setEditTag}
          onClose={() => setEditing(false)}
          onSave={handleSaveEdit}
        />
      </SystemBackground>
    </>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  notFoundCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    width: "100%",
    borderWidth: 1,
    borderColor: "#E2EAE0",
  },
  notFoundText: {
    color: "#7D8570",
    fontSize: 14,
  },
  goBackBtn: {
    marginTop: 14,
    backgroundColor: "#55903B",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
  goBackBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 28,
  },
  headerBlock: {
    marginBottom: 10,
  },
  postCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5EBE2",
    marginBottom: 14,
    elevation: 2,
    overflow: "hidden",
  },
  postHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 8,
  },
  authorLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 10,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 18,
  },
  authorMetaCol: {
    flex: 1,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  authorName: {
    fontSize: 15,
    fontWeight: "800",
    color: "#504B3A",
  },
  ownerBadge: {
    backgroundColor: "#E4F4E1",
    borderWidth: 1,
    borderColor: "#A5C695",
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
  },
  ownerBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#55903B",
  },
  timeMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  timeText: {
    fontSize: 12,
    color: "#7D8570",
    fontWeight: "500",
  },
  ownerBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  subtleIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F6F8F4",
    alignItems: "center",
    justifyContent: "center",
  },
  postBodyWrap: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 14,
  },
  postTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#504B3A",
    lineHeight: 24,
  },
  postBody: {
    fontSize: 15,
    color: "#504B3A",
    lineHeight: 22,
    marginTop: 8,
  },
  tagPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "#E4F4E1",
    borderColor: "#C8DCBE",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 12,
    gap: 4,
  },
  tagText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#55903B",
  },
  engagementRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  reactionsSummary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  reactionBubble: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#55903B",
    alignItems: "center",
    justifyContent: "center",
  },
  engagementText: {
    fontSize: 12.5,
    color: "#7D8570",
    fontWeight: "600",
  },
  divider: {
    height: 1,
    backgroundColor: "#EDF1EA",
    marginHorizontal: 14,
  },
  socialBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  socialBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    gap: 6,
  },
  socialBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#646F58",
  },
  socialBtnTextLiked: {
    color: "#55903B",
    fontWeight: "800",
  },
  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: "#B91C1C",
    fontSize: 13,
  },
  commentsHeading: {
    fontSize: 14,
    fontWeight: "800",
    color: "#504B3A",
    marginLeft: 4,
    marginBottom: 4,
  },
  composerBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E4EAE0",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  composerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 2,
  },
  composerAvatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 14,
  },
  commentInput: {
    flex: 1,
    backgroundColor: "#F3F6F1",
    borderWidth: 1,
    borderColor: "#E0E6DC",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    color: "#504B3A",
    maxHeight: 100,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#55903B",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 1,
  },
  sendBtnDisabled: {
    backgroundColor: "#C8DCBE",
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
