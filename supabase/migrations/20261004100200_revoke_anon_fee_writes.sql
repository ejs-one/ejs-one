-- Close the anon write hole on the fee functions.
--
-- capture_fee_payment, refresh_learner_balances and toggle_fee_block_override
-- were all SECURITY DEFINER with EXECUTE granted to anon. That means the
-- public anon key — which ships inside the parent app bundle and is visible to
-- anyone who unzips the APK — could rewrite the entire fee ledger, credit any
-- account to zero, or flip a fee block. Authentication was never required.
--
-- record_fee_payment() replaces the first of these and checks the caller's
-- role inside, so revoking it here is safe: the new admin UI calls the
-- replacement.

revoke execute on function public.capture_fee_payment(text, numeric, text)
  from anon, public;

revoke execute on function public.refresh_learner_balances(jsonb, date)
  from anon, public;

revoke execute on function public.toggle_fee_block_override(uuid, boolean)
  from anon, public;

grant execute on function public.capture_fee_payment(text, numeric, text)
  to authenticated, service_role;
grant execute on function public.refresh_learner_balances(jsonb, date)
  to authenticated, service_role;
grant execute on function public.toggle_fee_block_override(uuid, boolean)
  to authenticated, service_role;

-- parent_fee_balances stays read-only and authenticated-only.
revoke execute on function public.parent_fee_balances() from anon, public;
grant execute on function public.parent_fee_balances() to authenticated, service_role;

-- capture_fee_payment is superseded by record_fee_payment, which writes an
-- audit row and applies the payment to the balance in one transaction. Keep it
-- around rather than dropping it: an edge function or the Supabase dashboard
-- may still call it, and it is no longer reachable by anon.
comment on function public.capture_fee_payment(text, numeric, text) is
  'Superseded by record_fee_payment(), which also writes a fee_payments row. '
  'Not callable by anon. Migrate callers, then drop.';