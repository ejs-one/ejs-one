import { Link } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Landing page for a clerk account.
 *
 * Clerks are staff, so they belong in this portal rather than being told they are in
 * the wrong place. There is no clerk tooling built yet, so this says so plainly and
 * points at what does exist, instead of dropping them onto an empty teacher
 * dashboard they cannot use.
 */
const ClerkHome = () => (
  <div className="flex min-h-screen items-center justify-center bg-muted p-4">
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle>Clerk</CardTitle>
        <CardDescription>Your account is set up for school office use.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Clerk tools are not built in this portal yet. In the meantime, an administrator can
          register learners for you from Admin &rarr; Students, and the school's attendance
          records are all here.
        </p>
        <p className="text-sm text-muted-foreground">
          If you need day-to-day learner registration, ask an administrator to add you to the
          classes you look after.
        </p>
        <Link to="/" className="inline-block text-sm text-primary underline hover:text-primary/90">
          Go to my dashboard
        </Link>
      </CardContent>
    </Card>
  </div>
);

export default ClerkHome;
