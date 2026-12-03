-- Unified AI Media Moderation -> Safety Warning & Follower Notifications Migration
-- Applies idempotently to BOTH `profiles` and `eva_users` tables, plus `eva_follows` / `follows` and `eva_notifications`.

-- 1. Add safety violation tracking columns to `profiles` and `eva_users`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'profiles'
  ) THEN
    ALTER TABLE public.profiles
      ADD COLUMN IF NOT EXISTS media_violations_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS is_safety_flagged BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS safety_flagged_at TIMESTAMPTZ NULL;

    CREATE INDEX IF NOT EXISTS idx_profiles_is_safety_flagged
      ON public.profiles (is_safety_flagged)
      WHERE is_safety_flagged = TRUE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'eva_users'
  ) THEN
    ALTER TABLE public.eva_users
      ADD COLUMN IF NOT EXISTS media_violations_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS is_safety_flagged BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS safety_flagged_at TIMESTAMPTZ NULL;

    CREATE INDEX IF NOT EXISTS idx_eva_users_is_safety_flagged
      ON public.eva_users (is_safety_flagged)
      WHERE is_safety_flagged = TRUE;
  END IF;
END $$;

-- 2. Secure RPC: Increment media_violations_count on rejected upload,
--    flag user at 3rd violation (only once), and notify DISTINCT followers & following (excluding offender).
CREATE OR REPLACE FUNCTION public.record_media_violation(p_user_id TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid TEXT := auth.uid()::TEXT;
  v_target_uid TEXT;
  v_prev_count INTEGER := 0;
  v_new_count INTEGER := 0;
  v_was_flagged BOOLEAN := FALSE;
  v_now_flagged BOOLEAN := FALSE;
  v_newly_flagged BOOLEAN := FALSE;
  v_notified_count INTEGER := 0;
  v_has_profiles BOOLEAN := FALSE;
  v_has_eva_users BOOLEAN := FALSE;
  v_has_eva_follows BOOLEAN := FALSE;
  v_has_follows BOOLEAN := FALSE;
  v_has_eva_notifications BOOLEAN := FALSE;
BEGIN
  -- Security guard: an authenticated caller may only record violations for themselves
  IF v_caller_uid IS NOT NULL AND p_user_id IS NOT NULL AND btrim(p_user_id) <> '' AND btrim(p_user_id) <> v_caller_uid THEN
    RAISE EXCEPTION 'Forbidden: cannot modify another user violation counter';
  END IF;

  v_target_uid := COALESCE(NULLIF(btrim(v_caller_uid), ''), NULLIF(btrim(p_user_id), ''));
  IF v_target_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'missing_user_id'
    );
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles'
  ) INTO v_has_profiles;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'eva_users'
  ) INTO v_has_eva_users;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'eva_follows'
  ) INTO v_has_eva_follows;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'follows'
  ) INTO v_has_follows;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'eva_notifications'
  ) INTO v_has_eva_notifications;

  -- Read current state across profiles / eva_users (using highest count & OR of flag)
  IF v_has_profiles THEN
    SELECT
      GREATEST(v_prev_count, COALESCE(media_violations_count, 0)),
      (v_was_flagged OR COALESCE(is_safety_flagged, FALSE))
    INTO v_prev_count, v_was_flagged
    FROM public.profiles
    WHERE id::TEXT = v_target_uid
    LIMIT 1;
  END IF;

  IF v_has_eva_users THEN
    SELECT
      GREATEST(v_prev_count, COALESCE(media_violations_count, 0)),
      (v_was_flagged OR COALESCE(is_safety_flagged, FALSE))
    INTO v_prev_count, v_was_flagged
    FROM public.eva_users
    WHERE id::TEXT = v_target_uid
    LIMIT 1;
  END IF;

  v_new_count := COALESCE(v_prev_count, 0) + 1;
  v_newly_flagged := (v_new_count >= 3 AND NOT COALESCE(v_was_flagged, FALSE));
  v_now_flagged := (COALESCE(v_was_flagged, FALSE) OR v_newly_flagged);

  -- Update `profiles`
  IF v_has_profiles THEN
    UPDATE public.profiles
    SET
      media_violations_count = v_new_count,
      is_safety_flagged = v_now_flagged,
      safety_flagged_at = CASE
        WHEN v_newly_flagged THEN NOW()
        ELSE safety_flagged_at
      END
    WHERE id::TEXT = v_target_uid;
  END IF;

  -- Keep `eva_users` in sync
  IF v_has_eva_users THEN
    UPDATE public.eva_users
    SET
      media_violations_count = v_new_count,
      is_safety_flagged = v_now_flagged,
      safety_flagged_at = CASE
        WHEN v_newly_flagged THEN NOW()
        ELSE safety_flagged_at
      END
    WHERE id::TEXT = v_target_uid;
  END IF;

  -- On the 3rd violation (first time flagged ONLY), notify DISTINCT followers & following
  IF v_newly_flagged AND v_has_eva_notifications THEN
    WITH connected_users AS (
      SELECT DISTINCT related_id
      FROM (
        SELECT follower_id::TEXT AS related_id
        FROM public.eva_follows
        WHERE v_has_eva_follows AND following_id::TEXT = v_target_uid
        UNION
        SELECT following_id::TEXT AS related_id
        FROM public.eva_follows
        WHERE v_has_eva_follows AND follower_id::TEXT = v_target_uid
        UNION
        SELECT follower_id::TEXT AS related_id
        FROM public.follows
        WHERE v_has_follows AND following_id::TEXT = v_target_uid
          AND COALESCE(status, 'accepted') = 'accepted'
        UNION
        SELECT following_id::TEXT AS related_id
        FROM public.follows
        WHERE v_has_follows AND follower_id::TEXT = v_target_uid
          AND COALESCE(status, 'accepted') = 'accepted'
      ) raw_links
      WHERE related_id IS NOT NULL
        AND btrim(related_id) <> ''
        AND related_id <> v_target_uid
    ),
    inserted_rows AS (
      INSERT INTO public.eva_notifications (recipient_id, actor_id, type, is_read, created_at)
      SELECT
        connected_users.related_id::UUID,
        v_target_uid::UUID,
        'safety_warning',
        FALSE,
        NOW()
      FROM connected_users
      WHERE connected_users.related_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND v_target_uid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      RETURNING 1
    )
    SELECT COUNT(*) INTO v_notified_count FROM inserted_rows;
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'violations_count', v_new_count,
    'is_safety_flagged', v_now_flagged,
    'newly_flagged', v_newly_flagged,
    'notified_count', v_notified_count
  );
END;
$$;

-- 3. Secure Admin RPC: Reset user's media violations and remove safety warning flag
CREATE OR REPLACE FUNCTION public.reset_user_safety_violations(p_target_user_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid TEXT := auth.uid()::TEXT;
  v_is_admin BOOLEAN := FALSE;
  v_has_profiles BOOLEAN := FALSE;
  v_has_eva_users BOOLEAN := FALSE;
BEGIN
  IF p_target_user_id IS NULL OR btrim(p_target_user_id) = '' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'missing_target_user_id');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles'
  ) INTO v_has_profiles;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'eva_users'
  ) INTO v_has_eva_users;

  -- Verify caller is admin / moderator / founder
  IF v_caller_uid IS NOT NULL THEN
    IF v_has_eva_users THEN
      SELECT EXISTS (
        SELECT 1 FROM public.eva_users
        WHERE id::TEXT = v_caller_uid
          AND LOWER(COALESCE(role, '')) IN ('admin', 'moderator', 'founder')
      ) INTO v_is_admin;
    END IF;

    IF NOT v_is_admin AND v_has_profiles THEN
      SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id::TEXT = v_caller_uid
          AND LOWER(COALESCE(role, '')) IN ('admin', 'moderator', 'founder')
      ) INTO v_is_admin;
    END IF;

    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Forbidden: admin role required';
    END IF;
  END IF;

  IF v_has_profiles THEN
    UPDATE public.profiles
    SET
      media_violations_count = 0,
      is_safety_flagged = FALSE,
      safety_flagged_at = NULL
    WHERE id::TEXT = btrim(p_target_user_id);
  END IF;

  IF v_has_eva_users THEN
    UPDATE public.eva_users
    SET
      media_violations_count = 0,
      is_safety_flagged = FALSE,
      safety_flagged_at = NULL
    WHERE id::TEXT = btrim(p_target_user_id);
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'target_user_id', btrim(p_target_user_id)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_media_violation(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_user_safety_violations(TEXT) TO authenticated;
