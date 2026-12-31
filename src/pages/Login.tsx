import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/providers/auth";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { isAdminSurface, surfaceHome } from "@/lib/surface";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");
  const [code, setCode] = useState("");
  const { login, completeMfaLogin } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const inviteToken = params.get("invite");
  const acceptInvitation = trpc.email.acceptInvitation.useMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      if (challengeToken) {
        await completeMfaLogin(challengeToken, code);
      } else {
        const result = await login(email, password);
        if (result.mfaRequired) {
          setChallengeToken(result.challengeToken || "");
          setError("");
          return;
        }
      }
      if (inviteToken) await acceptInvitation.mutateAsync({ token: inviteToken });
      navigate(surfaceHome);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Invalid credentials");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Welcome back</CardTitle>
          <CardDescription>Sign in to your NexusOS account</CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            {challengeToken ? (
              <div className="space-y-2">
                <Label htmlFor="mfa-code">Authenticator or recovery code</Label>
                <Input id="mfa-code" value={code} onChange={e => setCode(e.target.value)} required autoFocus autoComplete="one-time-code" />
                <p className="text-sm text-slate-600">Your password was accepted. Enter the second-factor code to finish signing in.</p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <Link to="/forgot-password" className="text-sm text-blue-700 underline">Forgot password?</Link>
                  </div>
                  <Input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" />
                </div>
              </>
            )}
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {challengeToken ? "Verifying..." : "Signing in..."}</> : challengeToken ? "Verify and sign in" : "Sign In"}
            </Button>
          </form>
          {!isAdminSurface && (
            <p className="text-center text-sm text-slate-300 mt-4">
              Don&apos;t have an account? <Link to={`/register${inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : ""}`} className="text-blue-300 underline">Sign up</Link>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
