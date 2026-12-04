import { memo } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { THEME } from "@/constants/theme";
import { getCompanionOption } from "@/lib/companions";
import { formatRelativeTime, getFallbackAvatarId } from "@/lib/format";
import type { ForumPost } from "@/types/index";

interface ThreadCardProps {
  post: ForumPost;
  isOwn?: boolean;
  onPress: () => void;
  onLike?: () => void;
  onComment?: () => void;
  onShare?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
}

export const ThreadCard = memo(function ThreadCard({
  post,
  isOwn = false,
  onPress,
  onLike,
  onComment,
  onShare,
  onEdit,
  onDelete,
  onReport,
}: ThreadCardProps) {
  const authorName =
    post.profiles?.display_name ?? `Chef ${post.author_id.slice(0, 6)}`;
  const avatarId =
    post.profiles?.avatar_url || getFallbackAvatarId(post.author_id);
  const companionOpt = getCompanionOption(avatarId);

  const likeCount = post.like_count ?? 0;
  const replyCount = post.reply_count ?? 0;
  const liked = Boolean(post.liked_by_me);
  const hasEngagement = likeCount > 0 || replyCount > 0;

  return (
    <View style={styles.card}>
      {/* Facebook-style Post Header */}
      <View style={styles.headerRow}>
        <Pressable onPress={onPress} style={styles.authorLeft}>
          <View
            style={[
              styles.avatarCircle,
              {
                borderColor: companionOpt.accentColor,
                backgroundColor: companionOpt.badgeBg,
              },
            ]}
          >
            <Image
              source={companionOpt.image}
              style={styles.avatarImg}
              resizeMode="contain"
            />
          </View>
          <View style={styles.authorMetaCol}>
            <View style={styles.nameRow}>
              <Text style={styles.authorName} numberOfLines={1}>
                {authorName}
              </Text>
              {isOwn && (
                <View style={styles.youBadge}>
                  <Text style={styles.youBadgeText}>You</Text>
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
        </Pressable>

        {/* Subtle Top-Right Controls */}
        {isOwn && (onEdit || onDelete) ? (
          <View style={styles.ownerActions}>
            {onEdit && (
              <Pressable
                onPress={onEdit}
                hitSlop={8}
                style={styles.subtleIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Edit post"
              >
                <Ionicons name="create-outline" size={17} color="#646F58" />
              </Pressable>
            )}
            {onDelete && (
              <Pressable
                onPress={onDelete}
                hitSlop={8}
                style={styles.subtleIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Delete post"
              >
                <Ionicons name="trash-outline" size={17} color="#B91C1C" />
              </Pressable>
            )}
          </View>
        ) : !isOwn && onReport ? (
          <Pressable
            onPress={onReport}
            hitSlop={8}
            style={styles.subtleIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Report post"
          >
            <Ionicons name="flag-outline" size={16} color={THEME.colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {/* Post Content Body */}
      <Pressable onPress={onPress} style={styles.contentWrap}>
        <Text style={styles.title}>{post.title}</Text>
        {post.body ? (
          <Text style={styles.bodyText} numberOfLines={5}>
            {post.body}
          </Text>
        ) : null}

        {/* Recipe Hashtag / Topic Strip */}
        {post.recipe_tag ? (
          <View style={styles.tagRow}>
            <View style={styles.tagChip}>
              <Ionicons name="restaurant-outline" size={12} color={THEME.colors.brandDark} />
              <Text style={styles.tagText}>#{post.recipe_tag}</Text>
            </View>
          </View>
        ) : null}
      </Pressable>

      {/* Facebook-style Engagement Summary Bar (Reactions left, Comments right) */}
      {hasEngagement && (
        <Pressable onPress={onPress} style={styles.engagementRow}>
          <View style={styles.reactionsSummary}>
            {likeCount > 0 && (
              <>
                <View style={styles.reactionBubble}>
                  <Ionicons name="thumbs-up" size={10} color="#FFFFFF" />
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

          {replyCount > 0 && (
            <Text style={styles.engagementText}>
              {replyCount} {replyCount === 1 ? "comment" : "comments"}
            </Text>
          )}
        </Pressable>
      )}

      {/* Hairline Divider */}
      <View style={styles.divider} />

      {/* Facebook-style Flat 3-Column Action Footer: Like | Comment | Share */}
      <View style={styles.actionBar}>
        <Pressable
          onPress={onLike ?? onPress}
          hitSlop={4}
          style={styles.actionBtn}
        >
          <Ionicons
            name={liked ? "thumbs-up" : "thumbs-up-outline"}
            size={19}
            color={liked ? THEME.colors.brand : THEME.colors.textMuted}
          />
          <Text style={[styles.actionText, liked && styles.actionTextLiked]}>
            Like
          </Text>
        </Pressable>

        <Pressable
          onPress={onComment ?? onPress}
          hitSlop={4}
          style={styles.actionBtn}
        >
          <Ionicons name="chatbubble-outline" size={18} color="#646F58" />
          <Text style={styles.actionText}>Comment</Text>
        </Pressable>

        <Pressable
          onPress={onShare ?? onPress}
          hitSlop={4}
          style={styles.actionBtn}
        >
          <Ionicons name="arrow-redo-outline" size={19} color="#646F58" />
          <Text style={styles.actionText}>Share</Text>
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E5EBE2",
    elevation: 2,
    shadowColor: "#504B3A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    overflow: "hidden",
  },
  headerRow: {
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
    flexShrink: 1,
  },
  youBadge: {
    backgroundColor: THEME.colors.brandSoftBg,
    borderWidth: 1,
    borderColor: THEME.colors.brandLight,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
  },
  youBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: THEME.colors.brand,
  },
  timeMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  timeText: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    fontWeight: "500",
  },
  ownerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  subtleIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F6F8F4",
  },
  contentWrap: {
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: "800",
    color: "#504B3A",
    lineHeight: 22,
  },
  bodyText: {
    fontSize: 14.5,
    color: "#504B3A",
    lineHeight: 21,
    marginTop: 5,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 10,
    gap: 6,
  },
  tagChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: THEME.colors.brandSoftBg,
    borderColor: THEME.colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 4,
  },
  tagText: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.brandDark,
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
    backgroundColor: THEME.colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  engagementText: {
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    fontWeight: "600",
  },
  divider: {
    height: 1,
    backgroundColor: "#EDF1EA",
    marginHorizontal: 14,
  },
  actionBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 10,
    gap: 6,
  },
  actionText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#646F58",
  },
  actionTextLiked: {
    color: THEME.colors.brand,
    fontWeight: "800",
  },
});
