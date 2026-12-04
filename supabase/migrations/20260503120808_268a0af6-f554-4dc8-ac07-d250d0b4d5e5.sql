-- Intercom messages table
CREATE TABLE public.intercom_messages (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  sender_id UUID NOT NULL,
  recipient_id UUID NULL, -- NULL = all-call
  kind TEXT NOT NULL DEFAULT 'text', -- 'text' | 'voice'
  body TEXT NULL,
  audio_path TEXT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  read_at TIMESTAMP WITH TIME ZONE NULL
);

CREATE INDEX idx_intercom_recipient ON public.intercom_messages(recipient_id);
CREATE INDEX idx_intercom_created ON public.intercom_messages(created_at DESC);

ALTER TABLE public.intercom_messages ENABLE ROW LEVEL SECURITY;

-- Admins: full access
CREATE POLICY "Admins manage intercom_messages"
ON public.intercom_messages FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) AND sender_id = auth.uid());

-- Everyone can view messages addressed to them or to all
CREATE POLICY "Recipients view their intercom messages"
ON public.intercom_messages FOR SELECT TO authenticated
USING (recipient_id IS NULL OR recipient_id = auth.uid() OR sender_id = auth.uid());

-- Recipients can mark their own message as read
CREATE POLICY "Recipients update read state"
ON public.intercom_messages FOR UPDATE TO authenticated
USING (recipient_id = auth.uid() OR (recipient_id IS NULL AND auth.uid() IS NOT NULL))
WITH CHECK (recipient_id = auth.uid() OR (recipient_id IS NULL AND auth.uid() IS NOT NULL));

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.intercom_messages;
ALTER TABLE public.intercom_messages REPLICA IDENTITY FULL;

-- Storage bucket for voice recordings (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('intercom-audio', 'intercom-audio', false)
ON CONFLICT (id) DO NOTHING;

-- Admins can upload voice files
CREATE POLICY "Admins upload intercom audio"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'intercom-audio'
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

-- Admins can manage their own audio files
CREATE POLICY "Admins manage intercom audio"
ON storage.objects FOR ALL TO authenticated
USING (
  bucket_id = 'intercom-audio'
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
)
WITH CHECK (
  bucket_id = 'intercom-audio'
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

-- Authenticated users can read intercom audio (to play it back)
CREATE POLICY "Authenticated read intercom audio"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'intercom-audio');