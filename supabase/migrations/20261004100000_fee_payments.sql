-- Fee payments: an append-only record of every rand received.
--
-- Why a new table rather than calling capture_fee_payment():
--
--   * capture_fee_payment() updated learner_balances directly and left no
--     trace of who paid, when, or how. A balance that changed with no
--     explanation behind it is not an audit trail, and the school cannot
--     answer a parent who disputes an amount.
--   * It mutated whichever snapshot it found, so re-importing a SA-SAMS
--     ledger and then taking a payment interacted unpredictably. Payment is
--     now recorded separately and applied to the balance deterministically.
--   * It was SECURITY DEFINER and executable by anon, so the anon key could
--     credit any account. Nothing in public/ is callable by anon below.
--
-- The balance stays in learner_balances because that is what the SA-SAMS
-- import writes and what the parents' page reads. This table records *why*
-- a balance is what it is; refresh_learner_balances() already refuses to
-- overwrite a larger total_paid than the ledger carries, so a payment
-- survives the next import.

create table if not exists public.fee_payments (
  id                uuid primary key default gen_random_uuid(),
  enrolled_learner_id uuid not null references public.enrolled_learners(id) on delete cascade,
  student_id        uuid references public.students(id) on delete set null,
  account_no        text,

  amount            numeric(12,2) not null check (amount > 0),
  -- Only ever reduced by a refund; a correction is a new row so the history
  -- stays append-only and nothing has to be explained away later.
  refund_of         uuid references public.fee_payments(id),
  method            text not null check (
                      method in ('cash','eft','card','debit_order','cheque',
                                 'gateway','exemption','adjustment','writeoff')
                    ),

  -- What the payer gave us, for reconciliation against a bank statement.
  reference         text,
  note              text,

  -- Who or what recorded it: a profile for office staff, a gateway slug for
  -- a webhook, null for a seeded test row.
  recorded_by       uuid references public.profiles(id) on delete set null,
  recorded_by_name  text,
  gateway           text,
  gateway_reference text,
  gateway_status    text,

  payment_date      date not null default current_date,
  created_at        timestamptz not null default now(),

  -- A gateway payment must say which gateway, so a webhook row can always be
  -- traced back to the provider that sent it.
  constraint fee_payments_gateway_fields
    check (gateway is null or (gateway_reference is not null or gateway_status is not null))
);

comment on table public.fee_payments is
  'Append-only record of fee payments. learner_balances holds the balance; '
  'this holds the reason for it. Never update amount after insert — reverse '
  'with a refund row instead.';

-- The parent view reads "latest payment per learner".
create index if not exists fee_payments_enrolled_idx
  on public.fee_payments (enrolled_learner_id, payment_date desc);

create index if not exists fee_payments_student_idx
  on public.fee_payments (student_id)
  where student_id is not null;

-- A gateway reference must be unique: it is the idempotency key that stops a
-- retried webhook from recording the same payment twice. Partial, because
-- office-entered payments have no gateway reference at all.
create unique index if not exists fee_payments_gateway_ref_uniq
  on public.fee_payments (gateway, gateway_reference)
  where gateway is not null and gateway_reference is not null;

alter table public.fee_payments enable row level security;

-- Staff read everything; parents read their own children's payments only.
create policy "Staff read fee payments"
  on public.fee_payments for select
  to authenticated
  using (public.is_admin(auth.uid()) or public.is_clerk(auth.uid()));

-- A parent sees payments for a learner they are linked to. This is the
-- payment history that was previously impossible to show.
create policy "Parents read their children's payments"
  on public.fee_payments for select
  to authenticated
  using (
    public.has_role(auth.uid(), 'parent')
    and student_id in (select public.linked_student_ids(auth.uid()))
  );

-- Only the record_payment() function writes, and it is SECURITY DEFINER with
-- an admin/clerk check inside. There is deliberately no insert policy: a
-- direct insert from a client would let a payment exist without a recorded_by
-- or a method, which is exactly the hole this table exists to close.
grant select on public.fee_payments to authenticated;
grant all on public.fee_payments to service_role;