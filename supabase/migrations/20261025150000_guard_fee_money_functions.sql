-- Guard the three unguarded fee money functions.
--
-- Each of these is SECURITY DEFINER (so it runs as the owner, straight past
-- RLS) and each had no caller check of any kind. EXECUTE was granted to
-- authenticated, so any signed-in account -- every parent, every teacher --
-- could call them directly over POST /rpc/<name>, bypassing every policy on
-- the tables underneath.
--
-- Verified on the live database before this change, as a plain parent session,
-- inside a transaction that was rolled back:
--
--   capture_fee_payment('TEST001', 0.01)  -> EXECUTED, no authorization error
--   refresh_learner_balances([{owing 0}])-> EXECUTED, no authorization error
--   toggle_fee_block_override(id, true)  -> EXECUTED, no authorization error
--   record_fee_payment(...)              -> RAISED not_permitted  (correct)
--
-- The writes landed. Read back in the same transaction:
--
--   total_owing       5250.00 -> 0.00
--   total_paid        4250.00 -> 4250.01
--   balance           1000.00 -> -4250.01
--   override_fee_block    f   -> t
--
-- So a parent could zero their own debt, inflate their own payments, and lift
-- their own fee block. record_fee_payment already does this correctly -- it
-- refused the same parent with 'not_permitted: Only admins and clerks can
-- record a payment' -- and these three now match it.
--
-- What each one exposes, and why all three get the same guard:
--   * refresh_learner_balances is the admin CSV import path (FeeImport.tsx),
--     a real feature that must stay callable by staff.
--   * capture_fee_payment and toggle_fee_block_override are called by no code
--     in this repository -- only the generated types.ts mentions them. They are
--     pure attack surface with no legitimate caller. They are kept rather than
--     dropped, following the set_user_role precedent, so an admin can still use
--     them deliberately and any external tool depending on them keeps working.
--
-- Why the check lives in the body rather than only in a REVOKE: admin and clerk
-- are both members of authenticated, so authenticated must keep EXECUTE or the
-- staff features break. The authorisation therefore has to be in the body.
-- anon was already denied EXECUTE on all three (has_function_privilege checked
-- before writing this), so the REVOKEs below are belt-and-braces against a
-- future re-grant -- they are not what closes the hole.
--
-- Language note: toggle_fee_block_override was LANGUAGE sql. It becomes
-- plpgsql here so the guard can use PERFORM like its two siblings, making the
-- three bodies uniform and the guard impossible to miss on a future read.
--
-- Known separate gap, deliberately NOT fixed here (this migration is guard
-- only): capture_fee_payment writes only to learner_balances and never appends
-- to fee_payments, so it moves a balance without leaving a ledger row. That is
-- an audit-trail question for whoever owns the fee module, not an authorisation
-- one, and it should be decided rather than slipped in under a security fix.

CREATE OR REPLACE FUNCTION public.capture_fee_payment(
  p_account_no text, p_amount numeric, p_notes text DEFAULT NULL::text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_row public.learner_balances%ROWTYPE;
  v_existing RECORD;
BEGIN
  PERFORM app.raise_if_not(
    public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()),
    'not_permitted', 'Only admins and clerks can capture a fee payment');

  SELECT balance, total_owing, total_paid, as_of_date
  INTO v_existing
  FROM public.learner_balances
  WHERE account_no = p_account_no
  ORDER BY as_of_date DESC
  LIMIT 1;

  IF v_existing IS NULL THEN
    INSERT INTO public.learner_balances (account_no, surname, first_name, grade, total_owing, total_paid, balance, as_of_date, source_file)
    VALUES (p_account_no, 'UNKNOWN', 'UNKNOWN', NULL, 0, p_amount, -p_amount, CURRENT_DATE, 'manual-payment')
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.learner_balances
    SET total_paid = v_existing.total_paid + p_amount,
        balance = v_existing.total_owing - (v_existing.total_paid + p_amount),
        as_of_date = CURRENT_DATE,
        updated_at = now()
    WHERE account_no = p_account_no
      AND as_of_date = v_existing.as_of_date
    RETURNING * INTO v_row;
  END IF;

  RETURN json_build_object(
    'account_no', v_row.account_no,
    'balance', v_row.balance,
    'total_paid', v_row.total_paid,
    'total_owing', v_row.total_owing,
    'as_of_date', v_row.as_of_date
  );
END;
$function$;


CREATE OR REPLACE FUNCTION public.refresh_learner_balances(
  p_rows jsonb, p_snapshot_date date DEFAULT CURRENT_DATE)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_row jsonb;
  v_account text;
  v_surname text;
  v_first text;
  v_grade text;
  v_id text;
  v_owing numeric;
  v_paid numeric;
  v_balance numeric;
  v_source text;
  v_prior_paid numeric;
  v_upserted int := 0;
  v_linked int := 0;
BEGIN
  PERFORM app.raise_if_not(
    public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()),
    'not_permitted', 'Only admins and clerks can import learner balances');

  IF jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_account := COALESCE(v_row->>'account_no', '');
    IF v_account = '' THEN CONTINUE; END IF;

    v_surname := COALESCE(v_row->>'surname', '');
    v_first   := COALESCE(v_row->>'first_name', '');
    v_grade   := COALESCE(v_row->>'grade', '');
    v_id      := COALESCE(v_row->>'id_number', '');
    v_owing   := COALESCE((v_row->>'total_owing')::numeric, 0);
    v_paid    := COALESCE((v_row->>'total_paid')::numeric, 0);
    v_source  := COALESCE(v_row->>'source_file', 'fee-ledger');

    -- Best-known paid amount from any earlier row for this account
    SELECT COALESCE(max(total_paid), 0)
    INTO v_prior_paid
    FROM public.learner_balances
    WHERE account_no = v_account AND as_of_date <= p_snapshot_date;

    -- Preserve captured payments: never write a smaller total_paid than we
    -- already carry for the account.
    v_paid := GREATEST(v_paid, v_prior_paid);
    v_balance := v_owing - v_paid;

    INSERT INTO public.learner_balances
      (account_no, surname, first_name, grade, class_name, id_number,
       enrolled_learner_id, total_owing, total_paid, balance, as_of_date, source_file)
    VALUES
      (v_account, v_surname, v_first, v_grade, NULL, NULLIF(v_id, ''),
       NULL, v_owing, v_paid, v_balance, p_snapshot_date, v_source)
    ON CONFLICT (account_no, as_of_date) DO UPDATE SET
      surname = EXCLUDED.surname,
      first_name = EXCLUDED.first_name,
      grade = EXCLUDED.grade,
      id_number = COALESCE(EXCLUDED.id_number, public.learner_balances.id_number),
      total_owing = EXCLUDED.total_owing,
      total_paid = GREATEST(EXCLUDED.total_paid, public.learner_balances.total_paid),
      balance = EXCLUDED.total_owing - GREATEST(EXCLUDED.total_paid, public.learner_balances.total_paid),
      source_file = EXCLUDED.source_file,
      updated_at = now();

    v_upserted := v_upserted + 1;
  END LOOP;

  -- Link any balances to enrolled learners — by id_number or by fee account
  -- (account_no was stamped onto enrolled_learners from the ledger earlier),
  -- so the admin/clerk balance views get working override toggles.
  UPDATE public.learner_balances lb
  SET enrolled_learner_id = el.id
  FROM public.enrolled_learners el
  WHERE lb.enrolled_learner_id IS NULL
    AND (
      (lb.id_number IS NOT NULL AND lb.id_number <> '' AND lower(trim(lb.id_number)) = lower(trim(el.id_number)))
      OR (lb.account_no IS NOT NULL AND el.account_no IS NOT NULL AND lb.account_no = el.account_no)
    );
  GET DIAGNOSTICS v_linked = ROW_COUNT;

  RETURN json_build_object(
    'snapshot_date', p_snapshot_date,
    'rows', v_upserted,
    'linked', v_linked
  );
END;
$function$;


CREATE OR REPLACE FUNCTION public.toggle_fee_block_override(
  p_enrolled_learner_id uuid, p_override boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM app.raise_if_not(
    public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()),
    'not_permitted', 'Only admins and clerks can toggle a fee block override');

  UPDATE public.enrolled_learners
  SET override_fee_block = p_override
  WHERE id = p_enrolled_learner_id;
END;
$function$;


-- Belt and braces, matching the set_user_role guard. Postgres grants EXECUTE
-- to PUBLIC on every new function and this project also carries an explicit
-- grant-everything-to-anon, so an explicit grant can survive the loss of the
-- inherited one. anon is named directly for that reason.
REVOKE EXECUTE ON FUNCTION public.capture_fee_payment(text, numeric, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.capture_fee_payment(text, numeric, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.capture_fee_payment(text, numeric, text)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.refresh_learner_balances(jsonb, date) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.refresh_learner_balances(jsonb, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.refresh_learner_balances(jsonb, date)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.toggle_fee_block_override(uuid, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.toggle_fee_block_override(uuid, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.toggle_fee_block_override(uuid, boolean)
  TO authenticated, service_role;
