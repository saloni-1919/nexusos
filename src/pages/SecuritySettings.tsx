import { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/csrf";
import { useAuth } from "@/providers/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";
type Status = { enabled: boolean; emailVerified: boolean; recoveryCodesRemaining: number };
type Setup = { secret: string; keyUri: string; qrCode: string };

async function jsonRequest(path: string, init?: RequestInit) {
  const response = await apiFetch(`${API_BASE}${path}`, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Security request failed");
  return data;
}

export default function SecuritySettings() {
  const { user } = useAuth();
  const [status, setStatus] = useState<Status | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setStatus(await jsonRequest("/api/auth/mfa/status"));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh().catch((reason) => setError(reason.message)); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const run = async (action: () => Promise<void>) => {
    setLoading(true);
    setError("");
    try { await action(); }
    catch (reason: unknown) { setError(reason instanceof Error ? reason.message : "Security request failed"); }
    finally { setLoading(false); }
  };

  const beginSetup = () => run(async () => {
    setSetup(await jsonRequest("/api/auth/mfa/setup", { method: "POST" }));
    setRecoveryCodes([]);
  });

  const enable = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const result = await jsonRequest("/api/auth/mfa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      setRecoveryCodes(result.recoveryCodes);
      setSetup(null);
      setCode("");
      await refresh();
      toast.success("Multi-factor authentication enabled");
    });
  };

  const disable = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await jsonRequest("/api/auth/mfa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, code }),
      });
      setPassword("");
      setCode("");
      setRecoveryCodes([]);
      await refresh();
      toast.success("Multi-factor authentication disabled");
    });
  };

  const resendVerification = () => run(async () => {
    await jsonRequest("/api/auth/resend-verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: user?.email }),
    });
    toast.success("If the account needs verification, a new link was accepted");
  });

  const downloadCodes = () => {
    const blob = new Blob([`NexusOS recovery codes\nGenerated: ${new Date().toISOString()}\n\n${recoveryCodes.join("\n")}\n\nEach code can be used once. Store these securely.\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "nexusos-recovery-codes.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Security settings</h1>
        <p className="text-slate-500 dark:text-slate-400">Manage email verification and multi-factor authentication for {user?.email}.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div><CardTitle>Email verification</CardTitle><CardDescription>Confirm ownership of your account email address.</CardDescription></div>
            {status && <Badge variant={status.emailVerified ? "default" : "secondary"}>{status.emailVerified ? "Verified" : "Not verified"}</Badge>}
          </div>
        </CardHeader>
        {status && !status.emailVerified && <CardContent><Button variant="outline" onClick={resendVerification} disabled={loading}>Send verification link</Button></CardContent>}
      </Card>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div><CardTitle>Multi-factor authentication</CardTitle><CardDescription>Require a time-based authenticator code or a one-time recovery code at sign in.</CardDescription></div>
            {status && <Badge variant={status.enabled ? "default" : "secondary"}>{status.enabled ? `${status.recoveryCodesRemaining} recovery codes` : "Disabled"}</Badge>}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {status?.enabled ? (
            <form onSubmit={disable} className="space-y-4">
              <Alert><ShieldCheck className="h-4 w-4" /><AlertTitle>Second-factor protection is active</AlertTitle><AlertDescription>To disable it, confirm your password and a current authenticator or unused recovery code.</AlertDescription></Alert>
              <div className="space-y-2"><Label htmlFor="disable-password">Password</Label><Input id="disable-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" /></div>
              <div className="space-y-2"><Label htmlFor="disable-code">Authenticator or recovery code</Label><Input id="disable-code" value={code} onChange={(event) => setCode(event.target.value)} required autoComplete="one-time-code" /></div>
              <Button type="submit" variant="destructive" disabled={loading}><ShieldOff className="mr-2 h-4 w-4" /> Disable MFA</Button>
            </form>
          ) : setup ? (
            <div className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-[240px_1fr] sm:items-center">
                <img src={setup.qrCode} alt="QR code for adding NexusOS to your authenticator" className="h-60 w-60 rounded-lg bg-white p-2" />
                <div className="space-y-2"><Label htmlFor="mfa-secret">Manual setup key</Label><Input id="mfa-secret" readOnly value={setup.secret} className="font-mono" /><p className="text-sm text-slate-500 dark:text-slate-400">Add this key to an RFC 6238 authenticator, then enter its current six-digit code.</p></div>
              </div>
              <form onSubmit={enable} className="space-y-3">
                <Label htmlFor="enable-code">Six-digit authenticator code</Label>
                <div className="flex flex-col gap-3 sm:flex-row"><Input id="enable-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" /><Button type="submit" disabled={loading || code.length !== 6}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify and enable"}</Button></div>
              </form>
            </div>
          ) : (
            <Button onClick={beginSetup} disabled={loading || !status}><KeyRound className="mr-2 h-4 w-4" /> Set up authenticator</Button>
          )}
          {recoveryCodes.length > 0 && (
            <Alert><KeyRound className="h-4 w-4" /><AlertTitle>Save these recovery codes now</AlertTitle><AlertDescription><p className="mb-3">They are shown once. Each code can be used once if your authenticator is unavailable.</p><div className="mb-4 grid grid-cols-1 gap-2 rounded-md bg-slate-100 p-4 font-mono text-sm text-slate-900 sm:grid-cols-2 dark:bg-slate-800 dark:text-slate-100">{recoveryCodes.map((recovery) => <code key={recovery}>{recovery}</code>)}</div><Button type="button" variant="outline" onClick={downloadCodes}>Download recovery codes</Button></AlertDescription></Alert>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
