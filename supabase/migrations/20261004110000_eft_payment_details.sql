-- EFT payment instructions, so a parent can pay by bank transfer.
--
-- Most South African parents pay school fees by EFT rather than card, and an
-- EFT costs the school nothing while a card payment gives up roughly 3% of
-- every fee. So the useful thing to build before a gateway is not a payment
-- button but the instructions: who to pay, which account, and — the part that
-- actually matters at month end — which reference to quote so the money can be
-- matched to a child.
--
-- One row for the school. Held in the database rather than in app settings so
-- the bursar can correct a branch code without a deployment, and so a parent
-- and the office are always looking at the same numbers.
--
-- Only an admin may edit it. Banking details are the one field on this table
-- where a mistaken write sends real money somewhere unintended, so the clerk
-- can read them (they take payments) but cannot change them.

create table if not exists public.school_payment_details (
  id            boolean primary key default true
                check (id),              -- single row, enforced
  bank_name     text not null,
  account_name  text not null,
  account_number text not null,
  branch_code   text,
  account_type  text check (account_type in ('cheque','transmission','savings','current')),
  swift         text,

  -- Shown verbatim above the details. The place to say which reference to
  -- quote and what happens after a parent pays.
  instructions  text,
  -- Set false while a school is still confirming details, which hides the
  -- block from parents instead of showing them a wrong account number.
  published     boolean not null default false,

  updated_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles(id) on delete set null
);

comment on table public.school_payment_details is
  'Single row: the school''s banking details for EFT fee payments. Admin-writable. '
  'Unpublished until confirmed, so parents are never shown a wrong account number.';

alter table public.school_payment_details enable row level security;

-- Everyone signed in can read it: parents need the details to pay, staff need
-- them to reconcile a transfer against the bank feed.
create policy "Signed in users read payment details"
  on public.school_payment_details for select
  to authenticated
  using (true);

-- Admin only. A clerk takes payments but does not set the destination account.
create policy "Admins manage payment details"
  on public.school_payment_details for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

grant select on public.school_payment_details to authenticated;
grant all on public.school_payment_details to service_role;


-- The reference a parent quotes on an EFT.
--
-- account_no is already unique across all 440 fee accounts and is the number
-- the office and SA-SAMS already use, so there is no reason to invent a second
-- scheme. What was missing is handing it to the parent next to the amount, and
-- teaching the ledger what to expect when the money lands.
create or replace function public.parent_fee_instructions()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'published', (select published from public.school_payment_details where id),
    'bank_name', (select bank_name from public.school_payment_details where id),
    'account_name', (select account_name from public.school_payment_details where id),
    'account_number', (select account_number from public.school_payment_details where id),
    'branch_code', (select branch_code from public.school_payment_details where id),
    'account_type', (select account_type from public.school_payment_details where id),
    'swift', (select swift from public.school_payment_details where id),
    'instructions', (select instructions from public.school_payment_details where id),
    -- One line per child: what to type in the reference field. Built from the
    -- caller's own children only, so a parent sees their own accounts and no
    -- one else's.
    'references', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'student_id', s.id,
            'name',       s.full_name,
            'account_no', el.account_no,
            'balance',    lb.balance,
            'grade',      c.name
          )
          order by s.full_name
        )
        from public.enrolled_learners el
        join public.students s on s.id = el.student_id
        left join public.classes c on c.id = s.class_id
        left join lateral (
          select balance from public.learner_balances
          where enrolled_learner_id = el.id
          order by as_of_date desc
          limit 1
        ) lb on true
        where el.student_id in (select public.linked_student_ids(auth.uid()))
          and el.account_no is not null
      ),
      '[]'::jsonb
    )
  );
$$;

comment on function public.parent_fee_instructions() is
  'Bank details plus the per-learner EFT reference for the calling parent.';

revoke execute on function public.parent_fee_instructions() from anon, public;
grant execute on function public.parent_fee_instructions() to authenticated, service_role;