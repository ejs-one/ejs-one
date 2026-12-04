import { useAuth } from "@/hooks/useAuth";
import { SCHOOL } from "@/lib/school.config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldAlert, LogOut } from "lucide-react";

/**
 * Shown when a signed-in user has no staff role.
 *
 * This app is served from the same origin as Sunnydale One and shares its auth
 * session, so a parent who clicks through from the parent portal arrives here
 * already authenticated. They are not staff, so this is a dead end by design —
 * but it has to be an explained one, otherwise the role-based redirects below
 * bounce between /teacher and /auth forever.
 */
export default function StaffOnly() {
  const { user, signOut } = useAuth();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <ShieldAlert className="h-6 w-6 text-muted-foreground" />
          </div>
          <CardTitle className="text-2xl">Staff Portal</CardTitle>
          <CardDescription>
            This portal is for school staff, teachers and prefects
            {user?.email ? (
              <>
                {" "}
                but <span className="font-medium text-foreground">{user.email}</span> is a
                parent account.
              </>
            ) : null}
            . Parent communication and attendance for your child live in {SCHOOL.appName}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button asChild>
            <a href={SCHOOL.appUrl}>Go to {SCHOOL.appName}</a>
          </Button>
          <Button variant="outline" className="gap-2" onClick={signOut}>
            <LogOut className="h-4 w-4" /> Sign Out
          </Button>
          <p className="text-xs text-muted-foreground">
            Signing out here also signs you out of {SCHOOL.appName} — both apps share one
            {SCHOOL.brandName} account.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
