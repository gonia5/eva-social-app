-- Unified AI Visual Media Moderation Schema Migration
-- Adds moderation_status ('approved' | 'pending_review' | 'rejected') and moderation_reason
-- across posts, reels, and stories tables safely (idempotent).

DO $$
BEGIN
  -- 1. eva_posts
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'eva_posts') THEN
    ALTER TABLE public.eva_posts
      ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS moderation_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_eva_posts_moderation_status ON public.eva_posts (moderation_status);
  END IF;

  -- 2. posts
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'posts') THEN
    ALTER TABLE public.posts
      ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS moderation_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_posts_moderation_status ON public.posts (moderation_status);
  END IF;

  -- 3. eva_reels
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'eva_reels') THEN
    ALTER TABLE public.eva_reels
      ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS moderation_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_eva_reels_moderation_status ON public.eva_reels (moderation_status);
  END IF;

  -- 4. reels
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'reels') THEN
    ALTER TABLE public.reels
      ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS moderation_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_reels_moderation_status ON public.reels (moderation_status);
  END IF;

  -- 5. eva_stories
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'eva_stories') THEN
    ALTER TABLE public.eva_stories
      ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS moderation_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_eva_stories_moderation_status ON public.eva_stories (moderation_status);
  END IF;

  -- 6. stories
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'stories') THEN
    ALTER TABLE public.stories
      ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS moderation_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_stories_moderation_status ON public.stories (moderation_status);
  END IF;
END $$;
