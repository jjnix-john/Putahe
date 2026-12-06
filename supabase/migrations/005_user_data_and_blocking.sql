-- Putahe Cloud Sync (Cookbook & Pantry), User Blocking & Server-Side Share Notifications — Migration 005
-- Apply via: supabase db push (or paste into the Supabase SQL editor)

-- ─── 1. User Saved Recipes (Cloud Cookbook Sync) ──────────────────────────────

CREATE TABLE IF NOT EXISTS public.user_saved_recipes (
  user_id     UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  recipe_id   TEXT NOT NULL CHECK (char_length(btrim(recipe_id)) BETWEEN 1 AND 160),
  recipe_data JSONB NOT NULL,
  saved_at    BIGINT NOT NULL DEFAULT (extract(epoch FROM now()) * 1000)::BIGINT,
  PRIMARY KEY (user_id, recipe_id)
);

ALTER TABLE public.user_saved_recipes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "saved_recipes_select_own" ON public.user_saved_recipes;
CREATE POLICY "saved_recipes_select_own"
  ON public.user_saved_recipes FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_recipes_insert_own" ON public.user_saved_recipes;
CREATE POLICY "saved_recipes_insert_own"
  ON public.user_saved_recipes FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_recipes_update_own" ON public.user_saved_recipes;
CREATE POLICY "saved_recipes_update_own"
  ON public.user_saved_recipes FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_recipes_delete_own" ON public.user_saved_recipes;
CREATE POLICY "saved_recipes_delete_own"
  ON public.user_saved_recipes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_user_saved_recipes_user_saved_at
  ON public.user_saved_recipes (user_id, saved_at DESC);

-- ─── 2. User Pantry Ingredients (Cloud Pantry Sync) ───────────────────────────

CREATE TABLE IF NOT EXISTS public.user_pantry_ingredients (
  user_id        UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  id             TEXT NOT NULL CHECK (char_length(btrim(id)) BETWEEN 1 AND 120),
  name           TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  normalized_key TEXT NOT NULL CHECK (char_length(btrim(normalized_key)) BETWEEN 1 AND 100),
  quantity       TEXT CHECK (quantity IS NULL OR char_length(quantity) <= 40),
  unit           TEXT CHECK (unit IS NULL OR char_length(unit) <= 40),
  is_active      BOOLEAN NOT NULL DEFAULT true,
  added_at       BIGINT NOT NULL DEFAULT (extract(epoch FROM now()) * 1000)::BIGINT,
  PRIMARY KEY (user_id, id)
);

ALTER TABLE public.user_pantry_ingredients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pantry_select_own" ON public.user_pantry_ingredients;
CREATE POLICY "pantry_select_own"
  ON public.user_pantry_ingredients FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "pantry_insert_own" ON public.user_pantry_ingredients;
CREATE POLICY "pantry_insert_own"
  ON public.user_pantry_ingredients FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pantry_update_own" ON public.user_pantry_ingredients;
CREATE POLICY "pantry_update_own"
  ON public.user_pantry_ingredients FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pantry_delete_own" ON public.user_pantry_ingredients;
CREATE POLICY "pantry_delete_own"
  ON public.user_pantry_ingredients FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_user_pantry_user_added_at
  ON public.user_pantry_ingredients (user_id, added_at DESC);

-- ─── 3. Forum Blocked Users (UGC Safety / App Store Guideline 1.2) ────────────

CREATE TABLE IF NOT EXISTS public.forum_blocked_users (
  blocker_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

ALTER TABLE public.forum_blocked_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blocked_users_select_own" ON public.forum_blocked_users;
CREATE POLICY "blocked_users_select_own"
  ON public.forum_blocked_users FOR SELECT
  TO authenticated
  USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "blocked_users_insert_own" ON public.forum_blocked_users;
CREATE POLICY "blocked_users_insert_own"
  ON public.forum_blocked_users FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = blocker_id AND blocker_id <> blocked_id);

DROP POLICY IF EXISTS "blocked_users_delete_own" ON public.forum_blocked_users;
CREATE POLICY "blocked_users_delete_own"
  ON public.forum_blocked_users FOR DELETE
  TO authenticated
  USING (auth.uid() = blocker_id);

CREATE INDEX IF NOT EXISTS idx_forum_blocked_users_blocker
  ON public.forum_blocked_users (blocker_id);

-- ─── 4. Server-Side Post Share Notification RPC ───────────────────────────────
-- Creates a real notification for the post author when another authenticated user shares their post.

CREATE OR REPLACE FUNCTION public.record_post_share(p_post_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id    UUID := auth.uid();
  v_post_author UUID;
  v_post_title  TEXT;
  v_actor_name  TEXT;
BEGIN
  IF v_actor_id IS NULL OR p_post_id IS NULL THEN
    RETURN;
  END IF;

  SELECT author_id, title
    INTO v_post_author, v_post_title
    FROM public.forum_posts
   WHERE id = p_post_id;

  IF v_post_author IS NULL OR v_post_author = v_actor_id THEN
    RETURN;
  END IF;

  SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A chef')
    INTO v_actor_name
    FROM public.profiles
   WHERE id = v_actor_id;

  INSERT INTO public.forum_notifications (
    recipient_id, actor_id, actor_name, type, post_id, post_title, preview
  ) VALUES (
    v_post_author,
    v_actor_id,
    left(COALESCE(v_actor_name, 'A chef'), 60),
    'share',
    p_post_id,
    left(v_post_title, 160),
    left(COALESCE(v_actor_name, 'A chef') || ' shared "' || v_post_title || '"', 300)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_post_share(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_post_share(UUID) TO authenticated;
