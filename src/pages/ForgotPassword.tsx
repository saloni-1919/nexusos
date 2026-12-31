import { useState } from "react";
import { Link } from "react-router";
import { Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/csrf";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      const response = await apiFetch(`${API_BASE}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error("Unable to process the recovery request");
      setAccepted(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Recover your account</CardTitle>
          <CardDescription>Request a single-use password reset link valid for 30 minutes.</CardDescription>
        </CardHeader>
        <CardContent>
          {accepted ? (
            <div className="space-y-5 text-center">
              <p role="status" className="text-sm text-slate-600 dark:text-slate-300">If an eligible account exists for that address, recovery instructions have been accepted by the configured email transport.</p>
              <Button asChild className="w-full"><Link to="/login">Return to sign in</Link></Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="recovery-email">Email address</Label>
                <Input id="recovery-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Requesting…</> : "Send recovery link"}
              </Button>
              <p className="text-center text-sm text-slate-600 dark:text-slate-300"><Link to="/login" className="text-blue-700 underline dark:text-blue-300">Back to sign in</Link></p>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
