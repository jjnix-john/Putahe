import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { getCompanionOption } from "@/lib/companions";
import type { ForumReply } from "@/types/index";

interface ReplyCardProps {
  reply: ForumReply;
  isOwn: boolean;
  onDelete: () => void;
  onReport?: () => void;
}

function formatRelativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function getFallbackAvatarId(authorId: string): string {
  let hash = 0;
  for (let i = 0; i < authorId.length; i++) {
    hash = (hash * 31 + authorId.charCodeAt(i)) % 5;
  }
  return `companion-${(Math.abs(hash) % 5) + 1}`;
}

export function ReplyCard({
  reply,
  isOwn,
  onDelete,
  onReport,
}: ReplyCardProps) {
  const authorName =
    reply.profiles?.display_name ?? `Chef ${reply.author_id.slice(0, 6)}`;
  const avatarId =
    reply.profiles?.avatar_url || getFallbackAvatarId(reply.author_id);
  const companionOpt = getCompanionOption(avatarId);

  return (
    <View style={styles.row}>
      {/* Circular Commenter Avatar */}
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

      {/* Facebook-style Rounded Comment Bubble + Inline Meta Below */}
      <View style={styles.bubbleCol}>
        <View style={[styles.bubble, isOwn && styles.bubbleOwn]}>
          <View style={styles.nameRow}>
            <Text style={styles.authorName}>{authorName}</Text>
            {isOwn && <Text style={styles.authorTag}>Author</Text>}
          </View>
          <Text style={styles.bodyText}>{reply.body}</Text>
        </View>

        <View style={styles.metaRow}>
          <Text style={styles.timeText}>
            {formatRelativeTime(reply.created_at)}
          </Text>
          {isOwn ? (
            <>
              <Text style={styles.dotSep}>·</Text>
              <Pressable onPress={onDelete} hitSlop={8}>
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
            </>
          ) : onReport ? (
            <>
              <Text style={styles.dotSep}>·</Text>
              <Pressable onPress={onReport} hitSlop={8}>
                <Text style={styles.reportText}>Report</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
    gap: 9,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginTop: 2,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 14,
  },
  bubbleCol: {
    flex: 1,
  },
  bubble: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "#E4EAE0",
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  bubbleOwn: {
    backgroundColor: "#EEFBF0",
    borderColor: "#CDEFD2",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 2,
  },
  authorName: {
    fontSize: 13,
    fontWeight: "800",
    color: "#504B3A",
  },
  authorTag: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#2F9E44",
  },
  bodyText: {
    fontSize: 14,
    color: "#504B3A",
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 12,
    marginTop: 4,
    gap: 6,
  },
  timeText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#7D8570",
  },
  dotSep: {
    fontSize: 11.5,
    color: "#7D8570",
  },
  deleteText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#B91C1C",
  },
  reportText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#646F58",
  },
});
