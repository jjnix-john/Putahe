import { Share } from "react-native";
import { supabase } from "@/lib/supabase";
import { getDb } from "@/lib/database";
import {
  enforceRateLimit,
  sanitizeUserText,
  toSafeErrorMessage,
  validateModeratedContent,
} from "@/lib/security";
import type {
  BlockedUser,
  ForumNotification,
  ForumNotificationType,
  ForumPost,
  ForumReply,
} from "@/types/index";

// ─── Local Fallback State (for likes & notifications before SQL migration 002) ─

const LOCAL_LIKES_KEY = "forum_local_likes";
const LOCAL_NOTIFS_KEY = "forum_local_notifications";
const LOCAL_READ_IDS_KEY = "forum_local_read_notif_ids";
const LOCAL_CLEARED_AT_KEY = "forum_local_notifs_cleared_at";
const LOCAL_BLOCKED_USERS_KEY = "forum_local_blocked_users";

function isMissingTableError(error: { code?: string } | null | undefined): boolean {
  return (
    error?.code === "42P01" ||
    error?.code === "PGRST205" ||
    error?.code === "42883" ||
    error?.code === "PGRST202"
  );
}

function getNotificationKey(n: {
  type: string;
  post_id: string;
  actor_id: string;
  preview?: string;
}): string {
  return `${n.type}-${n.post_id}-${n.actor_id}-${(n.preview ?? "").slice(0, 90)}`;
}

async function getLocalClearedAt(): Promise<number> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      [LOCAL_CLEARED_AT_KEY]
    );
    if (row?.value) {
      const ts = Number(row.value);
      if (Number.isFinite(ts)) return ts;
    }
  } catch {
    // ignore
  }
  return 0;
}

async function saveLocalClearedAt(ts: number): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
      [LOCAL_CLEARED_AT_KEY, String(ts)]
    );
  } catch {
    // ignore
  }
}

// Lightweight listener so the Community tab badge & header bell stay synced
type UnreadListener = (count: number) => void;
const unreadListeners = new Set<UnreadListener>();

export function subscribeForumUnreadCount(
  listener: UnreadListener
): () => void {
  unreadListeners.add(listener);
  return () => {
    unreadListeners.delete(listener);
  };
}

export function emitForumUnreadCount(count: number): void {
  for (const listener of unreadListeners) {
    listener(Math.max(0, count));
  }
}

async function getLocalReadIds(): Promise<Set<string>> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      [LOCAL_READ_IDS_KEY]
    );
    if (row?.value) {
      return new Set<string>(JSON.parse(row.value) as string[]);
    }
  } catch {
    // ignore
  }
  return new Set<string>();
}

async function saveLocalReadIds(ids: Set<string>): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
      [LOCAL_READ_IDS_KEY, JSON.stringify([...ids].slice(-200))]
    );
  } catch {
    // ignore
  }
}

interface LocalLikesMap {
  // postId -> array of userIds who liked it locally
  [postId: string]: string[];
}

async function getLocalLikesMap(): Promise<LocalLikesMap> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      [LOCAL_LIKES_KEY]
    );
    if (row?.value) {
      return JSON.parse(row.value) as LocalLikesMap;
    }
  } catch {
    // ignore
  }
  return {};
}

async function saveLocalLikesMap(map: LocalLikesMap): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
      [LOCAL_LIKES_KEY, JSON.stringify(map)]
    );
  } catch {
    // ignore
  }
}

async function getLocalNotifications(): Promise<ForumNotification[]> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      [LOCAL_NOTIFS_KEY]
    );
    if (row?.value) {
      return JSON.parse(row.value) as ForumNotification[];
    }
  } catch {
    // ignore
  }
  return [];
}

async function saveLocalNotifications(
  list: ForumNotification[]
): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
      [LOCAL_NOTIFS_KEY, JSON.stringify(list.slice(0, 80))]
    );
  } catch {
    // ignore
  }
}

export async function recordForumNotification(params: {
  recipientId: string;
  actorId: string;
  actorName: string;
  type: ForumNotificationType;
  postId: string;
  postTitle: string;
  preview?: string;
}): Promise<void> {
  // Never store notifications intended for OTHER users in the current user's local device cache.
  // Cross-user likes/comments/shares are delivered server-side via Postgres triggers / RPCs.
  if (params.recipientId !== params.actorId) {
    return;
  }

  const newNotif: ForumNotification = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    recipient_id: params.recipientId,
    actor_id: params.actorId,
    actor_name: params.actorName,
    type: params.type,
    post_id: params.postId,
    post_title: params.postTitle,
    preview: params.preview,
    is_read: false,
    created_at: new Date().toISOString(),
  };

  const existing = await getLocalNotifications();
  await saveLocalNotifications([newNotif, ...existing]);
}

// ─── User Blocking (UGC Safety / App Store Guideline 1.2) ────────────────────

async function getLocalBlockedUsers(): Promise<BlockedUser[]> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM db_meta WHERE key = ?",
      [LOCAL_BLOCKED_USERS_KEY]
    );
    if (row?.value) {
      return JSON.parse(row.value) as BlockedUser[];
    }
  } catch {
    // ignore
  }
  return [];
}

async function saveLocalBlockedUsers(list: BlockedUser[]): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
      [LOCAL_BLOCKED_USERS_KEY, JSON.stringify(list)]
    );
  } catch {
    // ignore
  }
}

export async function getBlockedUsers(userId: string): Promise<BlockedUser[]> {
  const local = await getLocalBlockedUsers();
  const { data, error } = await supabase
    .from("forum_blocked_users")
    .select(
      `
      blocked_id, created_at,
      profiles:blocked_id ( display_name, avatar_url )
    `
    )
    .eq("blocker_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingTableError(error)) return local;
    return local;
  }

  const remote: BlockedUser[] = (data ?? []).map((row) => {
    const profile = (
      row as unknown as {
        profiles?: { display_name?: string | null; avatar_url?: string | null } | null;
      }
    ).profiles;
    return {
      blocked_id: row.blocked_id as string,
      display_name: profile?.display_name ?? null,
      avatar_url: profile?.avatar_url ?? null,
      created_at: row.created_at as string,
    };
  });

  await saveLocalBlockedUsers(remote);
  return remote;
}

export async function blockUser(params: {
  blockedId: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}): Promise<void> {
  enforceRateLimit("forum_block_user", 10, 60_000);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to block a user.");
  if (user.id === params.blockedId) {
    throw new Error("You cannot block yourself.");
  }

  const { error } = await supabase.from("forum_blocked_users").insert({
    blocker_id: user.id,
    blocked_id: params.blockedId,
  });

  if (error && error.code !== "23505" && !isMissingTableError(error)) {
    throw new Error(
      toSafeErrorMessage(error, "Could not block user right now.")
    );
  }

  const existing = await getLocalBlockedUsers();
  if (!existing.some((u) => u.blocked_id === params.blockedId)) {
    await saveLocalBlockedUsers([
      {
        blocked_id: params.blockedId,
        display_name: params.displayName ?? null,
        avatar_url: params.avatarUrl ?? null,
        created_at: new Date().toISOString(),
      },
      ...existing,
    ]);
  }
}

export async function unblockUser(blockedId: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to unblock a user.");

  const { error } = await supabase
    .from("forum_blocked_users")
    .delete()
    .eq("blocker_id", user.id)
    .eq("blocked_id", blockedId);

  if (error && !isMissingTableError(error)) {
    throw new Error(
      toSafeErrorMessage(error, "Could not unblock user right now.")
    );
  }

  const existing = await getLocalBlockedUsers();
  await saveLocalBlockedUsers(
    existing.filter((u) => u.blocked_id !== blockedId)
  );
}

/**
 * Lightweight query fetching only the current user's own post IDs & titles
 * (avoids loading the entire community feed just to check notifications).
 */
export async function getOwnPostSummaries(
  userId: string
): Promise<Pick<ForumPost, "id" | "title">[]> {
  const { data, error } = await supabase
    .from("forum_posts")
    .select("id, title")
    .eq("author_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return [];
  return (data ?? []) as Pick<ForumPost, "id" | "title">[];
}

// ─── Threads ──────────────────────────────────────────────────────────────────

/**
 * Fetch forum posts, most recent first, with pagination support.
 * Joins author profile, counts replies, and merges likes (remote + local fallback).
 */
export async function getThreads(
  currentUserId?: string,
  options?: { limit?: number; offset?: number }
): Promise<ForumPost[]> {
  const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);

  const { data, error } = await supabase
    .from("forum_posts")
    .select(
      `
      id, author_id, title, body, recipe_tag, created_at, updated_at,
      profiles ( id, display_name, avatar_url, created_at ),
      forum_replies ( count )
    `
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  const posts = data ?? [];
  const postIds = posts.map((row) => row.id as string);
  const localLikes = await getLocalLikesMap();

  // Read remote forum_likes scoped to the loaded posts (O(1) lookup map)
  const remoteLikesByPost = new Map<string, string[]>();
  let hasRemoteLikesTable = false;
  if (postIds.length > 0) {
    const { data: likesData, error: likesErr } = await supabase
      .from("forum_likes")
      .select("post_id, user_id")
      .in("post_id", postIds);
    if (!likesErr && likesData) {
      hasRemoteLikesTable = true;
      for (const l of likesData as { post_id: string; user_id: string }[]) {
        const list = remoteLikesByPost.get(l.post_id) ?? [];
        list.push(l.user_id);
        remoteLikesByPost.set(l.post_id, list);
      }
    } else if (likesErr && !isMissingTableError(likesErr)) {
      console.warn("Could not load forum_likes:", likesErr.code);
    }
  }

  return posts.map((row) => {
    const postId = row.id as string;
    const userSet = new Set<string>(
      hasRemoteLikesTable
        ? (remoteLikesByPost.get(postId) ?? [])
        : (localLikes[postId] ?? [])
    );

    return {
      ...row,
      recipe_tag: row.recipe_tag ?? null,
      updated_at: row.updated_at ?? null,
      reply_count:
        Array.isArray(row.forum_replies) && row.forum_replies.length > 0
          ? (row.forum_replies[0] as { count: number }).count
          : 0,
      like_count: userSet.size,
      liked_by_me: currentUserId ? userSet.has(currentUserId) : false,
    };
  }) as unknown as ForumPost[];
}

/**
 * Fetch a single post by ID with its author profile and like status.
 */
export async function getThreadById(
  id: string,
  currentUserId?: string
): Promise<ForumPost | null> {
  const { data, error } = await supabase
    .from("forum_posts")
    .select(
      `
      id, author_id, title, body, recipe_tag, created_at, updated_at,
      profiles ( id, display_name, avatar_url, created_at ),
      forum_replies ( count )
    `
    )
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw error;
  }

  const localLikes = await getLocalLikesMap();
  let userSet = new Set<string>(localLikes[id] ?? []);

  const { data: likesData, error: likesErr } = await supabase
    .from("forum_likes")
    .select("user_id")
    .eq("post_id", id);
  if (!likesErr && likesData) {
    userSet = new Set<string>(
      (likesData as { user_id: string }[]).map((l) => l.user_id)
    );
  } else if (likesErr && !isMissingTableError(likesErr)) {
    console.warn("Could not load post likes:", likesErr.code);
  }

  const row = data as unknown as ForumPost & {
    forum_replies?: { count: number }[];
  };

  return {
    ...row,
    reply_count:
      Array.isArray(row.forum_replies) && row.forum_replies.length > 0
        ? row.forum_replies[0].count
        : 0,
    like_count: userSet.size,
    liked_by_me: currentUserId ? userSet.has(currentUserId) : false,
  };
}

/**
 * Create a new forum thread. Requires an active auth session.
 */
export async function createThread(
  title: string,
  body: string,
  recipeTag?: string
): Promise<ForumPost> {
  enforceRateLimit("forum_create_thread", 4, 60_000);
  const cleanTitle = validateModeratedContent(title, "Title", 2, 120);
  const cleanBody = validateModeratedContent(body, "Body", 2, 2000);
  const cleanTag = recipeTag ? sanitizeUserText(recipeTag, 60) : null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Please sign in to create a post.");

  const { data, error } = await supabase
    .from("forum_posts")
    .insert({
      author_id: user.id,
      title: cleanTitle,
      body: cleanBody,
      recipe_tag: cleanTag || null,
    })
    .select(
      `
      id, author_id, title, body, recipe_tag, created_at, updated_at,
      profiles ( id, display_name, avatar_url, created_at )
    `
    )
    .single();

  if (error) {
    throw new Error(
      toSafeErrorMessage(error, "Could not publish thread. Please try again.")
    );
  }
  const created = {
    ...(data as unknown as ForumPost),
    reply_count: 0,
    like_count: 0,
    liked_by_me: false,
  };

  const actorName =
    created.profiles?.display_name ??
    (user.user_metadata?.display_name as string | undefined) ??
    user.email?.split("@")[0] ??
    "Chef";

  await recordForumNotification({
    recipientId: user.id,
    actorId: user.id,
    actorName,
    type: "post",
    postId: created.id,
    postTitle: created.title,
    preview: "Your discussion thread is now live in the Community!",
  });

  return created;
}

/**
 * Update an existing forum post owned by the current user.
 */
export async function updatePost(
  id: string,
  updates: { title: string; body: string; recipeTag?: string | null }
): Promise<ForumPost> {
  enforceRateLimit("forum_update_post", 6, 60_000);
  const cleanTitle = validateModeratedContent(updates.title, "Title", 2, 120);
  const cleanBody = validateModeratedContent(updates.body, "Body", 2, 2000);
  const cleanTag = updates.recipeTag
    ? sanitizeUserText(updates.recipeTag, 60)
    : null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to edit your post.");

  const { data, error } = await supabase
    .from("forum_posts")
    .update({
      title: cleanTitle,
      body: cleanBody,
      recipe_tag: cleanTag || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("author_id", user.id)
    .select(
      `
      id, author_id, title, body, recipe_tag, created_at, updated_at,
      profiles ( id, display_name, avatar_url, created_at )
    `
    )
    .single();

  if (error) {
    throw new Error(
      toSafeErrorMessage(error, "Could not update post. Please try again.")
    );
  }
  return data as unknown as ForumPost;
}

/**
 * Delete a post by ID. RLS + explicit author_id check enforces ownership.
 */
export async function deletePost(id: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to delete your post.");

  const { error } = await supabase
    .from("forum_posts")
    .delete()
    .eq("id", id)
    .eq("author_id", user.id);
  if (error) {
    throw new Error(
      toSafeErrorMessage(error, "Could not delete post. Please try again.")
    );
  }
}

// ─── Likes & Shares ───────────────────────────────────────────────────────────

/**
 * Toggle like on a post for the current user.
 * Updates both local persistence and Supabase `forum_likes` (if available) and emits a notification.
 */
export async function togglePostLike(
  post: ForumPost,
  userId: string,
  actorName: string
): Promise<{ liked: boolean; likeCount: number }> {
  const localMap = await getLocalLikesMap();
  const currentList = new Set<string>(localMap[post.id] ?? []);
  const wasLiked = post.liked_by_me || currentList.has(userId);

  if (wasLiked) {
    const { error: deleteErr } = await supabase
      .from("forum_likes")
      .delete()
      .eq("post_id", post.id)
      .eq("user_id", userId);
    if (deleteErr && !isMissingTableError(deleteErr)) {
      throw new Error(
        toSafeErrorMessage(deleteErr, "Could not update like right now.")
      );
    }
    currentList.delete(userId);
    localMap[post.id] = [...currentList];
    await saveLocalLikesMap(localMap);
    const nextCount = Math.max(0, (post.like_count ?? 1) - 1);
    return { liked: false, likeCount: nextCount };
  } else {
    const { error: insertErr } = await supabase.from("forum_likes").insert({
      post_id: post.id,
      user_id: userId,
    });
    if (
      insertErr &&
      !isMissingTableError(insertErr) &&
      insertErr.code !== "23505"
    ) {
      throw new Error(
        toSafeErrorMessage(insertErr, "Could not like post right now.")
      );
    }
    currentList.add(userId);
    localMap[post.id] = [...currentList];
    await saveLocalLikesMap(localMap);

    if (post.author_id !== userId) {
      await recordForumNotification({
        recipientId: post.author_id,
        actorId: userId,
        actorName,
        type: "like",
        postId: post.id,
        postTitle: post.title,
        preview: `${actorName} liked "${post.title}"`,
      });
    }

    const nextCount = (post.like_count ?? 0) + 1;
    return { liked: true, likeCount: nextCount };
  }
}

/**
 * Share a forum post via the native OS Share sheet and log a notification.
 */
export async function shareForumPost(
  post: ForumPost,
  userId?: string,
  actorName = "A chef"
): Promise<void> {
  const tagText = post.recipe_tag ? ` (#${post.recipe_tag})` : "";
  const message = `🍳 ${post.title}${tagText}\n\n"${post.body}"\n\n— Shared from Putahe Community`;

  const result = await Share.share({
    title: post.title,
    message,
  });

  if (result.action === Share.sharedAction && userId && post.author_id !== userId) {
    // Deliver share notification to post author server-side via SECURITY DEFINER RPC (Migration 005)
    const { error: shareErr } = await supabase.rpc("record_post_share", {
      p_post_id: post.id,
    });
    if (shareErr && !isMissingTableError(shareErr)) {
      console.warn("Could not record share notification:", shareErr.code);
    }
  }
}

// ─── Replies ──────────────────────────────────────────────────────────────────

/**
 * Fetch all replies for a post, oldest first.
 */
export async function getReplies(postId: string): Promise<ForumReply[]> {
  const { data, error } = await supabase
    .from("forum_replies")
    .select(
      `
      id, post_id, author_id, body, created_at,
      profiles ( id, display_name, avatar_url, created_at )
    `
    )
    .eq("post_id", postId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []) as unknown as ForumReply[];
}

/**
 * Post a reply to a thread and create a comment notification for the post author.
 */
export async function createReply(
  postId: string,
  body: string,
  postMeta?: { authorId: string; title: string }
): Promise<ForumReply> {
  enforceRateLimit("forum_create_reply", 8, 60_000);
  const cleanBody = validateModeratedContent(body, "Comment", 1, 1000);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Please sign in to post a comment.");

  const { data, error } = await supabase
    .from("forum_replies")
    .insert({
      post_id: postId,
      author_id: user.id,
      body: cleanBody,
    })
    .select(
      `
      id, post_id, author_id, body, created_at,
      profiles ( id, display_name, avatar_url, created_at )
    `
    )
    .single();

  if (error) {
    throw new Error(
      toSafeErrorMessage(error, "Could not post comment. Please try again.")
    );
  }
  const reply = data as unknown as ForumReply;

  const actorName =
    reply.profiles?.display_name ??
    (user.user_metadata?.display_name as string | undefined) ??
    user.email?.split("@")[0] ??
    "Chef";

  await recordForumNotification({
    recipientId: postMeta?.authorId ?? user.id,
    actorId: user.id,
    actorName,
    type: "comment",
    postId,
    postTitle: postMeta?.title ?? "Community Thread",
    preview: cleanBody.slice(0, 90),
  });

  return reply;
}

/**
 * Delete a reply by ID. RLS + explicit author_id check enforces ownership.
 */
export async function deleteReply(id: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to delete your comment.");

  const { error } = await supabase
    .from("forum_replies")
    .delete()
    .eq("id", id)
    .eq("author_id", user.id);
  if (error) {
    throw new Error(
      toSafeErrorMessage(error, "Could not delete comment. Please try again.")
    );
  }
}

/**
 * Report user-generated content (post or reply) for moderation review.
 */
export async function reportForumContent(params: {
  targetType: "post" | "reply";
  targetId: string;
  reason: string;
}): Promise<void> {
  enforceRateLimit("forum_report_content", 5, 60_000);
  const cleanReason = sanitizeUserText(params.reason, 300);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to submit a report.");

  const { error } = await supabase.from("forum_reports").insert({
    reporter_id: user.id,
    target_type: params.targetType,
    target_id: params.targetId,
    reason: cleanReason,
  });

  if (error) {
    if (error.code === "23505") {
      throw new Error("You have already reported this content.");
    }
    if (!isMissingTableError(error)) {
      throw new Error(
        toSafeErrorMessage(error, "Unable to submit report right now.")
      );
    }
  }
}

// ─── Notifications ────────────────────────────────────────────────────────────

/**
 * Fetch notifications for the current user (merges remote `forum_notifications` + local notifications).
 * Also synthesizes notifications from replies on the user's own posts so they never miss comments!
 */
export async function getNotifications(
  userId: string,
  myPosts: Pick<ForumPost, "id" | "title">[] = []
): Promise<ForumNotification[]> {
  const clearedAt = await getLocalClearedAt();
  const localList = (await getLocalNotifications()).filter(
    (n) =>
      n.recipient_id === userId &&
      new Date(n.created_at).getTime() > clearedAt
  );
  let remoteList: ForumNotification[] = [];

  const { data: remoteData, error: remoteErr } = await supabase
    .from("forum_notifications")
    .select("*")
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .limit(40);
  if (!remoteErr && remoteData) {
    remoteList = remoteData as unknown as ForumNotification[];
  } else if (remoteErr && !isMissingTableError(remoteErr)) {
    throw remoteErr;
  }

  // Also fetch recent replies from other users on the user's own posts (respecting clearedAt)
  const replyNotifs: ForumNotification[] = [];
  if (myPosts.length > 0) {
    const myPostIds = myPosts.map((p) => p.id);
    const postTitleMap = new Map(myPosts.map((p) => [p.id, p.title]));
    const { data: repliesData, error: repliesErr } = await supabase
      .from("forum_replies")
      .select(
        `
        id, post_id, author_id, body, created_at,
        profiles ( id, display_name )
      `
      )
      .in("post_id", myPostIds)
      .neq("author_id", userId)
      .order("created_at", { ascending: false })
      .limit(25);

    if (!repliesErr && repliesData) {
      for (const r of repliesData) {
        const row = r as unknown as ForumReply;
        if (new Date(row.created_at).getTime() <= clearedAt) continue;
        const actorName =
          row.profiles?.display_name ?? row.author_id.slice(0, 8);
        replyNotifs.push({
          id: `reply-${row.id}`,
          recipient_id: userId,
          actor_id: row.author_id,
          actor_name: actorName,
          type: "comment",
          post_id: row.post_id,
          post_title: postTitleMap.get(row.post_id) ?? "Your Post",
          preview: row.body.slice(0, 120),
          is_read: false,
          created_at: row.created_at,
        });
      }
    }
  }

  const readIds = await getLocalReadIds();
  const map = new Map<string, ForumNotification>();
  for (const n of [...remoteList, ...localList, ...replyNotifs]) {
    const key = getNotificationKey(n);
    if (!map.has(key)) {
      map.set(key, {
        ...n,
        is_read: n.is_read || readIds.has(n.id) || readIds.has(key),
      });
    }
  }

  const sorted = [...map.values()].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  emitForumUnreadCount(sorted.filter((n) => !n.is_read).length);
  return sorted;
}

export async function markNotificationRead(
  notification: ForumNotification,
  userId: string
): Promise<void> {
  const key = getNotificationKey(notification);
  const readIds = await getLocalReadIds();
  readIds.add(notification.id);
  readIds.add(key);
  await saveLocalReadIds(readIds);

  const local = await getLocalNotifications();
  const updated = local.map((n) =>
    n.id === notification.id ? { ...n, is_read: true } : n
  );
  await saveLocalNotifications(updated);

  if (!notification.id.startsWith("reply-") && notification.id.includes("-")) {
    const { error } = await supabase
      .from("forum_notifications")
      .update({ is_read: true })
      .eq("id", notification.id)
      .eq("recipient_id", userId);
    if (error && !isMissingTableError(error)) {
      console.warn("Could not mark remote notification read:", error.code);
    }
  }
}

export async function markAllNotificationsRead(
  userId: string,
  currentNotifications: ForumNotification[] = []
): Promise<void> {
  const readIds = await getLocalReadIds();
  const local = await getLocalNotifications();
  for (const n of [...local, ...currentNotifications]) {
    readIds.add(n.id);
    readIds.add(getNotificationKey(n));
  }
  await saveLocalReadIds(readIds);

  const updated = local.map((n) => ({ ...n, is_read: true }));
  await saveLocalNotifications(updated);
  emitForumUnreadCount(0);

  const { error } = await supabase
    .from("forum_notifications")
    .update({ is_read: true })
    .eq("recipient_id", userId);
  if (error && !isMissingTableError(error)) {
    console.warn("Could not mark all remote notifications read:", error.code);
  }
}

export async function clearAllNotifications(userId: string): Promise<void> {
  await saveLocalClearedAt(Date.now());
  await saveLocalNotifications([]);
  emitForumUnreadCount(0);
  const { error } = await supabase
    .from("forum_notifications")
    .delete()
    .eq("recipient_id", userId);
  if (error && !isMissingTableError(error)) {
    throw new Error(
      toSafeErrorMessage(error, "Could not clear notifications right now.")
    );
  }
}
