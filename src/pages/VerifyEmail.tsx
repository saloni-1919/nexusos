import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/csrf";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const [state, setState] = useState<"loading" | "success" | "error">(params.get("token") ? "loading" : "error");
  const [message, setMessage] = useState(params.get("token") ? "Verifying your email address…" : "The verification link is missing its token.");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = params.get("token");
    if (!token) return;
    void apiFetch(`${API_BASE}/api/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "Verification failed");
      setState("success");
      setMessage("Your email address is verified. You can now use all account security features.");
    }).catch((error: unknown) => {
      setState("error");
      setMessage(error instanceof Error ? error.message : "Verification failed");
    });
  }, [params]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Email verification</CardTitle>
          <CardDescription>NexusOS account security</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 text-center">
          <div className="flex justify-center" aria-hidden="true">
            {state === "loading" && <Loader2 className="h-10 w-10 animate-spin text-blue-600" />}
            {state === "success" && <CheckCircle2 className="h-10 w-10 text-green-600" />}
            {state === "error" && <XCircle className="h-10 w-10 text-red-600" />}
          </div>
          <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{message}</p>
          <Button asChild className="w-full"><Link to="/login">Continue to sign in</Link></Button>
        </CardContent>
      </Card>
    </div>
  );
}
