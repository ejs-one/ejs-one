import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { Shirt, Clock3, ArrowRight, FileWarning } from "lucide-react";
import { format } from "date-fns";

export default function PrefectDashboard() {
  const { user } = useAuth();
  const [uniformCount, setUniformCount] = useState(0);
  const [lateCount, setLateCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const today = format(new Date(), "yyyy-MM-dd");
    Promise.all([
      supabase.from("uniform_logs").select("id", { count: "exact", head: true }).eq("prefect_id", user.id).eq("incident_date", today),
      supabase.from("late_comers").select("id", { count: "exact", head: true }).eq("prefect_id", user.id).eq("incident_date", today),
    ]).then(([u, l]) => {
      setUniformCount(u.count || 0);
      setLateCount(l.count || 0);
      setLoading(false);
    });
  }, [user]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Prefect Dashboard</h1>
        <p className="text-muted-foreground mt-1">Log uniform issues, late comers, and learner conduct.</p>
      </div>

      <Card className="border-2 border-primary/40 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent hover:border-primary transition-colors">
        <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
              <FileWarning className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Log a Learner</h2>
              <p className="text-sm text-muted-foreground">
                Report non-academic discipline issues (uniform, fighting, smoking, bullying, etc.). Academic offences remain with teachers.
              </p>
            </div>
          </div>
          <Button asChild size="lg">
            <Link to="/prefect/conduct-log">Log Learner <ArrowRight className="ml-1 h-4 w-4" /></Link>
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="border-2 hover:border-primary/50 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Uniform logs today</CardTitle>
            <Shirt className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{loading ? "—" : uniformCount}</div>
            <Button asChild variant="link" className="px-0 mt-2">
              <Link to="/prefect/uniform-log">Log uniform issue <ArrowRight className="ml-1 h-4 w-4" /></Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-2 hover:border-primary/50 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Late comers today</CardTitle>
            <Clock3 className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{loading ? "—" : lateCount}</div>
            <Button asChild variant="link" className="px-0 mt-2">
              <Link to="/prefect/late-comers">Log late comer <ArrowRight className="ml-1 h-4 w-4" /></Link>
            </Button>
          </CardContent>
        </Card>
      </div>

    </div>
  );
}
