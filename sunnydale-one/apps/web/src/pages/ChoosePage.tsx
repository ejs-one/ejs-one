import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  isRegisterPath,
  REGISTER_APP_PATH,
  roleLabel,
  safeNext,
  SCHOOL,
  staffRolesOf,
  type Role,
} from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { fetchMyRoles, writeActiveRole } from '@/lib/roles';
import { Button, Card } from '@/components/ui';

/** Sentinel for the "stay here" option, which is not a Role. */
const PORTAL_CHOICE = 'portal';

/**
 * Shown when an account could belong in more than one place.
 *
 * The choice is written to the same localStorage key the register app reads, so the
 * portal already knows which view to open by the time it boots, and the account is
 * not asked again on the next sign-in.
 */
export function ChoosePage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void fetchMyRoles(session.user.id).then((r) => {
      if (!cancelled) setRoles(staffRolesOf(r));
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  function choose(role: Role) {
    setChosen(role);
    // Remembered for the register portal, which reads this same key to know which
    // view to open once it boots. It no longer decides where sign-in lands — that
    // is asked every time now, so this is only the portal's own preference.
    writeActiveRole(role);

    // A deep link that points anywhere other than the register still wins: they
    // followed a link into this app, and sending them to the portal instead would
    // drop them on the wrong page.
    const next = safeNext(searchParams.get('next'));
    if (next && !isRegisterPath(next)) {
      navigate(next, { replace: true });
      return;
    }
    // Same origin, different app: this app's router would swallow the path.
    window.location.replace(next ?? REGISTER_APP_PATH);
  }

  function choosePortal() {
    setChosen(PORTAL_CHOICE);
    navigate('/', { replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      <div className="w-full max-w-80">
        <Card>
          <div className="space-y-4">
            <div>
              <h1 className="text-lg font-semibold text-slate-800">Where would you like to start?</h1>
              <p className="text-sm text-slate-500">
                Your account can reach both sides of {SCHOOL.brandName}. Pick one &mdash; you can switch at
                any time.
              </p>
            </div>
            {roles === null ? (
              <p className="text-sm text-slate-500">Checking your roles&hellip;</p>
            ) : (
              <div className="space-y-2">
                <Button onClick={choosePortal} disabled={chosen !== null}>
                  {chosen === PORTAL_CHOICE ? 'Opening…' : `Stay on ${SCHOOL.appName}`}
                </Button>
                {roles.map((role) => (
                  <Button key={role} onClick={() => choose(role)} disabled={chosen !== null}>
                    {chosen === role ? 'Opening…' : `Open the register as ${roleLabel(role)}`}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
