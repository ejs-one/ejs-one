import { useState, useEffect } from "react";
import { SCHOOL } from "@/lib/school.config";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { appHomePath, sharedLoginHref } from "@/lib/basePath";
import LoadingScreen from "@/components/LoadingScreen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { Clock, XCircle } from "lucide-react";
import schoolBadge from "@/assets/school-badge.png";
import PasswordInput from "@/components/PasswordInput";
import { z } from "zod";

const emailSchema = z.string().trim().email("Invalid email address").max(255);
const passwordSchema = z.string().min(6, "Password must be at least 6 characters").max(128);

type SignupRole = "teacher" | "prefect";

export default function Auth() {
  const [isLogin, setIsLogin] = useState(true);
  const [signupRole, setSignupRole] = useState<SignupRole>("teacher");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: "pending" | "rejected" | "info"; message: string } | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user, role, accountStatus, loading } = useAuth();

  // On the shared origin there is one sign-in page, and it belongs to Sunnydale One.
  // A react-router <Navigate> would be caught by this app's catch-all route and
  // bounce straight back here, so this has to be a real navigation.
  //
  // Only while signed out, and only once the session has actually been looked up:
  // handing off before we know would drag an already-signed-in staff member off to
  // the sign-in page, and the effect below would send them onward at the same time.
  const handoff =
    loading || user
      ? null
      : sharedLoginHref(
          import.meta.env.BASE_URL,
          window.location.pathname,
          window.location.search,
        );
  useEffect(() => {
    if (handoff) window.location.replace(handoff);
  }, [handoff]);

  useEffect(() => {
    if (!loading && user) {
      if (role === "admin" || accountStatus === "approved") {
        navigate("/", { replace: true });
      } else if (accountStatus === "rejected") {
        setStatusMessage({ type: "rejected", message: "Your account has been rejected by an administrator." });
        supabase.auth.signOut();
      } else if (accountStatus === "pending") {
        setStatusMessage({ type: "pending", message: "Your account is pending admin approval. Please wait." });
        supabase.auth.signOut();
      }
    }
  }, [user, role, accountStatus, loading, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatusMessage(null);

    const emailResult = emailSchema.safeParse(email);
    if (!emailResult.success) {
      toast({ title: "Error", description: emailResult.error.errors[0].message, variant: "destructive" });
      return;
    }
    const passResult = passwordSchema.safeParse(password);
    if (!passResult.success) {
      toast({ title: "Error", description: passResult.error.errors[0].message, variant: "destructive" });
      return;
    }

    setSubmitting(true);
    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          toast({ title: "Login failed", description: error.message, variant: "destructive" });
        }
      } else {
        if (!fullName.trim()) {
          toast({ title: "Error", description: "Full name is required", variant: "destructive" });
          setSubmitting(false);
          return;
        }
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${appHomePath(import.meta.env.BASE_URL, window.location.pathname)}`,
            data: { full_name: fullName.trim(), signup_role: signupRole },
          },
        });
        if (error) {
          const msg = error.message.includes("already registered")
            ? "This email is already registered. Please log in instead."
            : error.message;
          toast({ title: "Sign up failed", description: msg, variant: "destructive" });
        } else {
          toast({ title: "Check your email", description: "We sent you a confirmation link." });
        }
      }
    } catch (error: any) {
      console.error("Auth error:", error);
      toast({ title: "Error", description: error?.message || "An unexpected error occurred", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  }

  if (handoff) return <LoadingScreen />;
  if (loading) return null;

  return (
    <div className="flex min-h-screen items-center justify-center p-4" style={{ background: 'linear-gradient(135deg, hsl(45 90% 55%) 0%, hsl(45 85% 65%) 25%, hsl(40 30% 92%) 50%, hsl(220 15% 20%) 85%, hsl(0 0% 8%) 100%)' }}>
      <div className="w-full max-w-md space-y-5 animate-fade-in">
        <Card className="shadow-lg border-0 bg-card">
          <CardHeader className="text-center pb-4">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl overflow-hidden">
              <img src={schoolBadge} alt={SCHOOL.shortName} className="h-14 w-14 object-contain" />
            </div>
            <CardTitle className="text-2xl font-bold tracking-tight">
              {isLogin ? "Welcome Back" : signupRole === "prefect" ? "Prefect Registration" : "Teacher Registration"}
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {isLogin
                ? "Sign in to manage your school attendance"
                : signupRole === "prefect"
                ? "Register a new prefect account"
                : "Register a new teacher account"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {statusMessage && (
              <Alert variant={statusMessage.type === "rejected" ? "destructive" : "default"} className="mb-4">
                {statusMessage.type === "rejected" ? (
                  <XCircle className="h-4 w-4" />
                ) : (
                  <Clock className="h-4 w-4" />
                )}
                <AlertDescription>{statusMessage.message}</AlertDescription>
              </Alert>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              {!isLogin && (
                <>
                  <div className="space-y-2">
                    <Label>Register as</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSignupRole("teacher")}
                        className={`rounded-md border-2 px-3 py-2.5 text-sm font-semibold transition-all ${
                          signupRole === "teacher"
                            ? "border-primary bg-primary text-primary-foreground shadow-sm"
                            : "border-border bg-background text-muted-foreground hover:border-primary/50"
                        }`}
                      >
                        Teacher
                      </button>
                      <button
                        type="button"
                        onClick={() => setSignupRole("prefect")}
                        className={`rounded-md border-2 px-3 py-2.5 text-sm font-semibold transition-all ${
                          signupRole === "prefect"
                            ? "border-primary bg-primary text-primary-foreground shadow-sm"
                            : "border-border bg-background text-muted-foreground hover:border-primary/50"
                        }`}
                      >
                        Prefect
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Full Name</Label>
                    <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Mrs De Lange" required />
                  </div>
                </>
              )}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={signupRole === "prefect" && !isLogin ? "prefect@school.com" : "teacher@school.com"} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
              </div>
              <Button type="submit" className="w-full font-semibold" disabled={submitting}>
                {submitting ? "Please wait..." : isLogin ? "Sign In" : signupRole === "prefect" ? "Create Prefect Account" : "Create Teacher Account"}
              </Button>
              {isLogin && (
                <div className="text-center">
                  <button type="button" onClick={() => navigate("/forgot-password")} className="text-sm text-muted-foreground transition-colors hover:text-primary">
                    Forgot your password?
                  </button>
                </div>
              )}
            </form>
            <div className="mt-5 text-center text-sm text-muted-foreground">
              {isLogin ? "Don't have an account?" : "Already have an account?"}{" "}
              <button onClick={() => { setIsLogin(!isLogin); setStatusMessage(null); }} className="font-medium text-primary transition-colors hover:text-primary/80">
                {isLogin ? "Register" : "Sign in"}
              </button>
            </div>
            <div className="mt-6 rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">
              <p className="font-medium text-foreground">One {SCHOOL.brandName} account</p>
              <p className="mt-1">
                Parents &amp; guardians: view attendance, homework &amp; school news on{" "}
                <a href={SCHOOL.appUrl} target="_blank" rel="noreferrer" className="font-medium text-primary transition-colors hover:text-primary/80 hover:underline">
                  {SCHOOL.appName} ↗
                </a>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
