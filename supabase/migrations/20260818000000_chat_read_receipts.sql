-- Instagram-style per-user read receipts for Dyno Global Chat
-- Stores one row per user (the latest message they have read), strictly excluding the ghost main admin.

CREATE TABLE IF NOT EXISTS public.chat_read_receipts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_seen_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  last_seen_created_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_read_receipts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_read_receipts;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Authenticated users can read chat read receipts" ON public.chat_read_receipts;
CREATE POLICY "Authenticated users can read chat read receipts"
  ON public.chat_read_receipts FOR SELECT TO authenticated
  USING (
    NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = chat_read_receipts.user_id AND p.is_admin = true
    )
  );

DROP POLICY IF EXISTS "Non-admin users can upsert own read receipt" ON public.chat_read_receipts;
CREATE POLICY "Non-admin users can upsert own read receipt"
  ON public.chat_read_receipts FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND NOT public.is_admin()
  );

DROP POLICY IF EXISTS "Non-admin users can update own read receipt" ON public.chat_read_receipts;
CREATE POLICY "Non-admin users can update own read receipt"
  ON public.chat_read_receipts FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND NOT public.is_admin())
  WITH CHECK (user_id = auth.uid() AND NOT public.is_admin());

DROP POLICY IF EXISTS "Users can delete own read receipt" ON public.chat_read_receipts;
CREATE POLICY "Users can delete own read receipt"
  ON public.chat_read_receipts FOR DELETE TO authenticated
  USING (user_id = auth.uid());
