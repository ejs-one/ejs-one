import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock, XCircle, LogOut } from "lucide-react";

export default function PendingApproval() {
  const { accountStatus, signOut } = useAuth();
  const isRejected = accountStatus === "rejected";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            {isRejected ? (
              <XCircle className="h-6 w-6 text-destructive" />
            ) : (
              <Clock className="h-6 w-6 text-muted-foreground" />
            )}
          </div>
          <CardTitle className="text-2xl">
            {isRejected ? "Account Rejected" : "Pending Approval"}
          </CardTitle>
          <CardDescription>
            {isRejected
              ? "Your account has been rejected by an administrator. Please contact the school office for assistance."
              : "Your account is awaiting admin approval. You'll be able to access the system once an administrator approves your account."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" className="gap-2" onClick={signOut}>
            <LogOut className="h-4 w-4" /> Sign Out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
