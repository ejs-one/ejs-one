-- Announcements: optional required acknowledgement from parents.
-- Parents acknowledge via announcement_reads (extended with acknowledgement fields).

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS requires_acknowledgement boolean NOT NULL DEFAULT false;

ALTER TABLE public.announcement_reads
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz,
  ADD COLUMN IF NOT EXISTS ack_comment text;

-- Backfill: existing reads count as acknowledged for old rows.
UPDATE public.announcement_reads
SET acknowledged_at = read_at
WHERE acknowledged_at IS NULL;

CREATE INDEX IF NOT EXISTS announcement_reads_ack_idx
  ON public.announcement_reads (announcement_id, acknowledged_at);
