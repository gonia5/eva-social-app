-- Real-time Live Watch Party Rooms table for BISHO Chats List & In-Chat opt-in banner
CREATE TABLE IF NOT EXISTS public.watch_parties (
  room_id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  is_group BOOLEAN NOT NULL DEFAULT FALSE,
  host_id TEXT NOT NULL,
  host_name TEXT NOT NULL DEFAULT 'مستخدم',
  host_avatar TEXT,
  participant_ids TEXT[] NOT NULL DEFAULT '{}',
  video_url TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'youtube',
  video_id TEXT,
  title TEXT,
  thumbnail TEXT,
  channel_name TEXT,
  current_time DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_playing BOOLEAN NOT NULL DEFAULT TRUE,
  viewer_ids TEXT[] NOT NULL DEFAULT '{}',
  viewer_count INTEGER NOT NULL DEFAULT 1,
  max_viewers INTEGER NOT NULL DEFAULT 30,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_watch_parties_active ON public.watch_parties (is_active, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_watch_parties_chat_id ON public.watch_parties (chat_id);

ALTER TABLE public.watch_parties ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'watch_parties' AND policyname = 'watch_parties_select_all'
  ) THEN
    CREATE POLICY watch_parties_select_all ON public.watch_parties FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'watch_parties' AND policyname = 'watch_parties_insert_auth'
  ) THEN
    CREATE POLICY watch_parties_insert_auth ON public.watch_parties FOR INSERT WITH CHECK (auth.role() = 'authenticated');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'watch_parties' AND policyname = 'watch_parties_update_auth'
  ) THEN
    CREATE POLICY watch_parties_update_auth ON public.watch_parties FOR UPDATE USING (auth.role() = 'authenticated');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'watch_parties' AND policyname = 'watch_parties_delete_auth'
  ) THEN
    CREATE POLICY watch_parties_delete_auth ON public.watch_parties FOR DELETE USING (auth.role() = 'authenticated');
  END IF;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.watch_parties;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
