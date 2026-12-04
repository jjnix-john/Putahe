-- Putahe Security Hardening, Indexes & Server-Side Triggers — Migration 004
-- Apply via: supabase db push (or paste into the Supabase SQL editor)

-- ─── 1. Fix handle_new_user() search_path & Stop Leaking Email Prefixes ───────

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  safe_name TEXT;
BEGIN
  safe_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''),
    'Chef'
  );
  safe_name := left(safe_name, 50);

  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, safe_name)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- ─── 2. Restrict Community Table Reads to Authenticated Users Only ────────────

DROP POLICY IF EXISTS "profiles_select_public" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "posts_select_public" ON public.forum_posts;
DROP POLICY IF EXISTS "posts_select_authenticated" ON public.forum_posts;
CREATE POLICY "posts_select_authenticated"
  ON public.forum_posts FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "replies_select_public" ON public.forum_replies;
DROP POLICY IF EXISTS "replies_select_authenticated" ON public.forum_replies;
CREATE POLICY "replies_select_authenticated"
  ON public.forum_replies FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "likes_select_public" ON public.forum_likes;
DROP POLICY IF EXISTS "likes_select_authenticated" ON public.forum_likes;
CREATE POLICY "likes_select_authenticated"
  ON public.forum_likes FOR SELECT
  TO authenticated
  USING (true);

-- ─── 3. Additional Column Length Constraints ──────────────────────────────────

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_avatar_url_length,
  ADD CONSTRAINT profiles_avatar_url_length
    CHECK (avatar_url IS NULL OR char_length(btrim(avatar_url)) <= 300);

ALTER TABLE public.forum_notifications
  DROP CONSTRAINT IF EXISTS forum_notifications_actor_name_length,
  ADD CONSTRAINT forum_notifications_actor_name_length
    CHECK (char_length(btrim(actor_name)) BETWEEN 1 AND 60),
  DROP CONSTRAINT IF EXISTS forum_notifications_post_title_length,
  ADD CONSTRAINT forum_notifications_post_title_length
    CHECK (char_length(btrim(post_title)) BETWEEN 1 AND 160),
  DROP CONSTRAINT IF EXISTS forum_notifications_preview_length,
  ADD CONSTRAINT forum_notifications_preview_length
    CHECK (preview IS NULL OR char_length(preview) <= 300);

-- ─── 4. Lock Down forum_notifications (No Client INSERT + Guard UPDATE) ───────

DROP POLICY IF EXISTS "notifications_insert_authenticated" ON public.forum_notifications;

CREATE OR REPLACE FUNCTION public.guard_notification_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user <> 'service_role' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
       OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
       OR NEW.actor_name IS DISTINCT FROM OLD.actor_name
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.post_id IS DISTINCT FROM OLD.post_id
       OR NEW.post_title IS DISTINCT FROM OLD.post_title
       OR NEW.preview IS DISTINCT FROM OLD.preview
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'Only is_read may be updated on notifications';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_notification_update ON public.forum_notifications;
CREATE TRIGGER trg_guard_notification_update
  BEFORE UPDATE ON public.forum_notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_notification_update();

-- Server-side trigger: generate notification when another user likes a post
CREATE OR REPLACE FUNCTION public.notify_on_forum_like()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_author UUID;
  v_post_title  TEXT;
  v_actor_name  TEXT;
BEGIN
  SELECT author_id, title
    INTO v_post_author, v_post_title
    FROM public.forum_posts
   WHERE id = NEW.post_id;

  IF v_post_author IS NULL OR v_post_author = NEW.user_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A chef')
    INTO v_actor_name
    FROM public.profiles
   WHERE id = NEW.user_id;

  INSERT INTO public.forum_notifications (
    recipient_id, actor_id, actor_name, type, post_id, post_title, preview
  ) VALUES (
    v_post_author,
    NEW.user_id,
    left(COALESCE(v_actor_name, 'A chef'), 60),
    'like',
    NEW.post_id,
    left(v_post_title, 160),
    left(COALESCE(v_actor_name, 'A chef') || ' liked "' || v_post_title || '"', 300)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_forum_like ON public.forum_likes;
CREATE TRIGGER trg_notify_on_forum_like
  AFTER INSERT ON public.forum_likes
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_forum_like();

-- Server-side trigger: generate notification when another user replies to a post
CREATE OR REPLACE FUNCTION public.notify_on_forum_reply()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_author UUID;
  v_post_title  TEXT;
  v_actor_name  TEXT;
BEGIN
  SELECT author_id, title
    INTO v_post_author, v_post_title
    FROM public.forum_posts
   WHERE id = NEW.post_id;

  IF v_post_author IS NULL OR v_post_author = NEW.author_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A chef')
    INTO v_actor_name
    FROM public.profiles
   WHERE id = NEW.author_id;

  INSERT INTO public.forum_notifications (
    recipient_id, actor_id, actor_name, type, post_id, post_title, preview
  ) VALUES (
    v_post_author,
    NEW.author_id,
    left(COALESCE(v_actor_name, 'A chef'), 60),
    'comment',
    NEW.post_id,
    left(v_post_title, 160),
    left(NEW.body, 120)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_forum_reply ON public.forum_replies;
CREATE TRIGGER trg_notify_on_forum_reply
  AFTER INSERT ON public.forum_replies
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_forum_reply();

-- ─── 5. Durable Per-User Rate Limiting for Edge Functions ─────────────────────

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  user_id       UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  action        TEXT NOT NULL,
  window_start  TIMESTAMPTZ NOT NULL DEFAULT now(),
  request_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, action)
);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
-- Intentionally NO client RLS policies: only accessible via service_role / SECURITY DEFINER

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_user_id        UUID,
  p_action         TEXT,
  p_max_requests   INTEGER DEFAULT 10,
  p_window_seconds INTEGER DEFAULT 60
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now           TIMESTAMPTZ := now();
  v_window_start  TIMESTAMPTZ;
  v_request_count INTEGER;
BEGIN
  IF p_user_id IS NULL OR p_action IS NULL OR char_length(btrim(p_action)) = 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.api_rate_limits (user_id, action, window_start, request_count)
  VALUES (p_user_id, p_action, v_now, 1)
  ON CONFLICT (user_id, action) DO UPDATE
    SET window_start = CASE
          WHEN public.api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
            THEN v_now
          ELSE public.api_rate_limits.window_start
        END,
        request_count = CASE
          WHEN public.api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
            THEN 1
          ELSE public.api_rate_limits.request_count + 1
        END
  RETURNING window_start, request_count INTO v_window_start, v_request_count;

  RETURN v_request_count <= p_max_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(UUID, TEXT, INTEGER, INTEGER) TO service_role;

-- ─── 6. Foreign Key & Sort Indexes ────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_forum_posts_author_id
  ON public.forum_posts (author_id);

CREATE INDEX IF NOT EXISTS idx_forum_posts_created_at
  ON public.forum_posts (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_forum_replies_post_created
  ON public.forum_replies (post_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_forum_replies_author_id
  ON public.forum_replies (author_id);

CREATE INDEX IF NOT EXISTS idx_forum_likes_user_id
  ON public.forum_likes (user_id);

CREATE INDEX IF NOT EXISTS idx_forum_notifications_recipient_created
  ON public.forum_notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_forum_reports_target
  ON public.forum_reports (target_type, target_id);

-- ─── 7. Supabase Realtime Publication Entries ─────────────────────────────────

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.forum_posts;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.forum_replies;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.forum_likes;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.forum_notifications;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
