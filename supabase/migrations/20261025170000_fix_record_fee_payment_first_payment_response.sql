-- record_fee_payment returned nulls for a learner's very first payment.
--
-- The response reads v_balance as if it were the pre-payment snapshot:
--
--   'balance',    v_balance.total_owing - (v_balance.total_paid + p_amount),
--   'total_owing', v_balance.total_owing,
--   'total_paid',  v_balance.total_paid + p_amount,
--
-- which is right on the update branch -- v_balance is selected before the
-- update runs. The else branch, taken when the learner has an enrolled record
-- but no balance row yet, inserted the new row and left v_balance unset, so all
-- three fields came back as JSON null while the stored row was correct.
--
-- Why it mattered: FeePayments.tsx builds its confirmation toast with
-- rand(result.balance), and rand is n.toLocaleString(...). Evaluating that
-- argument throws a TypeError before toast() is ever called, so a successful
-- payment produced no confirmation, left the form filled in, skipped the list
-- refresh, and re-enabled the submit button -- an office admin would click
-- Record payment again and write a duplicate row into an append-only ledger.
--
-- The fix keeps one invariant on both branches: v_balance holds the
-- PRE-payment snapshot, and the existing response arithmetic is unchanged.
-- On the insert branch that snapshot is a fresh account -- owing 0, paid 0 --
-- which makes balance = 0 - (0 + p_amount) = -p_amount, matching exactly the
-- row just stored (total_paid p_amount, balance -p_amount).
--
-- Verified before applying that this branch was unreachable from the office
-- screen: 0 enrolled learners have an account_no with no balance row, and 0 of
-- the 2,635 selectable rows miss the lookup, because the screen only lists
-- learner_balances rows and passes that row's account_no back. It becomes
-- reachable the moment a learner is enrolled with an account before the
-- SA-SAMS import runs, which is a normal mid-term state.
--
-- No signature change: same ten arguments, same jsonb return, so nothing
-- calling it -- including capture_fee_payment() -- needs to move.

create or replace function public.record_fee_payment(
  p_account_no        text,
  p_amount            numeric,
  p_method            text,
  p_notes             text default null,
  p_reference         text default null,
  p_payment_date      date   default current_date,
  p_recorded_by       uuid   default auth.uid(),
  p_recorded_by_name  text   default null,
  p_gateway           text   default null,
  p_gateway_reference text   default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_el      public.enrolled_learners%rowtype;
  v_balance public.learner_balances%rowtype;
  v_payment public.fee_payments%rowtype;
  v_student uuid;
  v_name    text;
begin
  -- Errors are sanitised before they leave the function. A raw
  -- `no_data_found` or check-violation message carries table and column names
  -- into the client, which tells a caller the schema of something they are not
  -- allowed to touch. The caller gets a stable code and the real reason is
  -- logged where only staff can read it.
  --
  -- The anon role has no USAGE on schema app, so the detail goes to the
  -- server log rather than failing the call.
  perform app.raise_if_not(
    p_gateway is not null or public.is_admin(auth.uid()) or public.is_clerk(auth.uid()),
    'not_permitted', 'Only admins and clerks can record a payment'
  );

  perform app.raise_if_not(
    p_amount is not null and p_amount > 0,
    'bad_amount', 'Payment amount must be greater than zero'
  );

  perform app.raise_if_not(
    p_method in ('cash','eft','card','debit_order','cheque',
                 'gateway','exemption','adjustment','writeoff'),
    'bad_method', 'Unknown payment method: ' || coalesce(p_method, '(none)')
  );

  select * into v_el
  from public.enrolled_learners
  where account_no = p_account_no
  order by created_at
  limit 1;

  perform app.raise_if_not(
    found, 'unknown_account', 'No fee account matches ' || coalesce(p_account_no, '(none)')
  );

  -- Cache the register learner on the payment so the parent policy can find it
  -- without a join, and so history survives if the bridge is ever re-cut.
  v_student := v_el.student_id;
  select full_name into v_name
  from public.profiles
  where id = p_recorded_by;

  insert into public.fee_payments (
    enrolled_learner_id, student_id, account_no, amount, method,
    reference, note, recorded_by, recorded_by_name,
    gateway, gateway_reference, payment_date
  ) values (
    v_el.id, v_student, p_account_no, p_amount, p_method,
    p_reference, p_notes, p_recorded_by,
    coalesce(p_recorded_by_name, v_name),
    p_gateway, p_gateway_reference, p_payment_date
  )
  returning * into v_payment;

  -- Apply the payment to the most recent balance snapshot. Only total_paid
  -- moves: the ledger owns total_owing, so an import can raise what is owed
  -- without erasing a payment, and refresh_learner_balances() refuses to write
  -- a total_paid below what has already been captured.
  --
  -- INVARIANT: on leaving this block v_balance holds the PRE-payment snapshot,
  -- which is what the response below arithmetic expects. The update branch gets
  -- that for free because the select runs first. The insert branch has no
  -- earlier row, so it states the fresh-account snapshot explicitly instead of
  -- leaving the fields null.
  select * into v_balance
  from public.learner_balances
  where enrolled_learner_id = v_el.id or account_no = p_account_no
  order by as_of_date desc
  limit 1;

  if found then
    update public.learner_balances
    set total_paid = total_paid + p_amount,
        balance    = total_owing - (total_paid + p_amount),
        updated_at = now()
    where id = v_balance.id;
  else
    -- No ledger snapshot yet: start one so the parent sees the payment. The
    -- row stores the post-payment figures (paid p_amount, balance -p_amount);
    -- v_balance below is set to the figures as they were immediately before,
    -- so the response subtracts p_amount exactly once.
    insert into public.learner_balances (
      account_no, surname, first_name, grade, enrolled_learner_id,
      total_owing, total_paid, balance, as_of_date, source_file
    ) values (
      p_account_no, v_el.surname, v_el.first_name, v_el.current_grade, v_el.id,
      0, p_amount, -p_amount, p_payment_date, 'payment-only'
    );

    v_balance.total_owing := 0;
    v_balance.total_paid  := 0;
  end if;

  return jsonb_build_object(
    'payment_id',        v_payment.id,
    'account_no',        p_account_no,
    'amount',            p_amount,
    'method',            p_method,
    'balance',           v_balance.total_owing - (v_balance.total_paid + p_amount),
    'total_owing',       v_balance.total_owing,
    'total_paid',        v_balance.total_paid + p_amount,
    'learner',           v_el.first_name || ' ' || v_el.surname,
    'student_id',        v_student,
    'payment_date',      p_payment_date
  );
end;
$$;

-- Unchanged, repeated so this migration stands alone: authenticated only. anon
-- had EXECUTE on the old capture_fee_payment and on the import function; both
-- are tightened in the companion migration.
revoke execute on function public.record_fee_payment(text, numeric, text, text, text, date, uuid, text, text, text) from anon, public;
grant execute on function public.record_fee_payment(text, numeric, text, text, text, date, uuid, text, text, text) to authenticated, service_role;
