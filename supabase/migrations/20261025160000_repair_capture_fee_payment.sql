-- Repair capture_fee_payment: it was a second, broken path into the ledger.
--
-- Three defects, all closed by making it delegate to record_fee_payment():
--
--  1. It never wrote to fee_payments. It only INSERTed/UPDATEed
--     learner_balances, so a payment moved a family's balance with no ledger
--     row -- escaping the append-only guarantee from outside rather than
--     through it. Now the ledger row comes first, because record_fee_payment
--     writes it.
--
--  2. Its unknown-account branch was dead code. It inserted
--     grade = NULL into learner_balances.grade, which is NOT NULL, so that
--     branch has raised 23502 every time since the function was written.
--     Reproduced identically before and after the guard migration, so it is
--     not a regression -- it simply never worked. The branch is now gone:
--     record_fee_payment looks the account up in enrolled_learners and raises
--     'unknown_account' rather than inventing a balance row, which is the
--     behaviour chosen over auto-creating one with UNKNOWN/UNKNOWN and an
--     unlinked enrolment.
--
--  3. It had no amount validation. total_paid = total_paid + p_amount
--     accepted zero and negative figures, so a negative p_amount would have
--     walked total_paid backwards. record_fee_payment requires amount > 0.
--
-- Delegation rather than a local fix is deliberate: two hand-written ledger
-- writes are two places for the guarantee to drift apart. This keeps one code
-- path that can move a balance, so 'no balance moves without a ledger row' is
-- a property of one function instead of a convention two functions must both
-- remember.
--
-- The local guard stays even though record_fee_payment has its own. Two
-- independent defences is the pattern set by the set_user_role guard: if a
-- future edit repoints this body, the outer check still refuses before any
-- work happens. record_fee_payment is called with p_gateway NULL, so its own
-- guard collapses to the same is_admin OR is_clerk test.
--
-- Signature: p_method is appended as a fourth, defaulted parameter rather
-- than inserted in front of p_notes, so any existing positional call keeps
-- its meaning. Nothing in this repository calls the function -- only the
-- generated types.ts mentions it -- but an external tool might. Its default is
-- 'adjustment' rather than a guess at cash or eft: an unspecified method is
-- recorded honestly as a manual entry instead of being mislabelled, and every
-- value the caller does pass still has to clear record_fee_payment's method
-- whitelist.
--
-- Returns json as before, casting record_fee_payment's jsonb, so the declared
-- contract does not change underneath any caller.
--
-- Known and deliberately left alone here: record_fee_payment reads its
-- response payload from v_balance, which is unset when it takes its own
-- no-snapshot branch, so balance/total_owing/total_paid come back null for a
-- very first payment. The stored rows are correct -- only the returned values
-- are null. That is a response-shape bug in a function this migration does not
-- otherwise touch, and it should be decided rather than slipped in alongside.

DROP FUNCTION public.capture_fee_payment(text, numeric, text);

CREATE OR REPLACE FUNCTION public.capture_fee_payment(
  p_account_no text,
  p_amount numeric,
  p_notes text DEFAULT NULL::text,
  p_method text DEFAULT 'adjustment')
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM app.raise_if_not(
    public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()),
    'not_permitted', 'Only admins and clerks can capture a fee payment');

  -- Single write path: this appends the ledger row, validates the amount and
  -- the method, refuses an account it cannot find in enrolled_learners, and
  -- only then moves total_paid.
  v_result := public.record_fee_payment(
    p_account_no => p_account_no,
    p_amount     => p_amount,
    p_method     => p_method,
    p_notes      => p_notes
  );

  RETURN v_result::json;
END;
$function$;


-- The old signature's grants went away with DROP FUNCTION. Same belt and
-- braces as its siblings: anon is named directly because an explicit grant can
-- survive the loss of the inherited one.
REVOKE EXECUTE ON FUNCTION public.capture_fee_payment(text, numeric, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.capture_fee_payment(text, numeric, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.capture_fee_payment(text, numeric, text, text)
  TO authenticated, service_role;
