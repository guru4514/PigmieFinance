import { useState, useEffect } from "react";
import { supabase } from "../../../shared/lib/supabase";
import { Button } from "../../../shared/components/ui/button";
import { Input } from "../../../shared/components/ui/input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "../../../shared/components/ui/card";
import { Link, useNavigate } from "react-router-dom";
import {
  listAuthenticators,
  verifyAuthenticator,
} from "../../../shared/lib/mfa";
import { useAuth } from "../../../shared/hooks/use-auth";
import {
  resolvePostPasswordUpdateNavigation,
  resolveUpdatePasswordError,
  validateNewPassword,
} from "../lib/update-password-contract";

type TotpFactors = Awaited<ReturnType<typeof listAuthenticators>>;

export function UpdatePasswordPage() {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [factors, setFactors] = useState<TotpFactors>([]);
  const [factorId, setFactorId] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const [resolvingProfile, setResolvingProfile] = useState(false);
  const { user, isLoading: authLoading, retryProfile } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    const linkFailed = [
      window.location.search.slice(1),
      window.location.hash.slice(1),
    ].some((value) => {
      const params = new URLSearchParams(value);
      return params.has("error") || params.has("error_code");
    });
    const check = () =>
      supabase.auth
        .getSession()
        .then(({ data: { session }, error }) => {
          if (alive) {
            setReady(
              !linkFailed &&
                !error &&
                !!session &&
                !!session.expires_at &&
                session.expires_at * 1000 > Date.now(),
            );
            setChecking(false);
          }
        })
        .catch(() => {
          if (alive) {
            setReady(false);
            setChecking(false);
          }
        });
    void check();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void check();
    });
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const destination = resolvePostPasswordUpdateNavigation({
      passwordUpdated,
      authLoading: authLoading || resolvingProfile,
      userType: user?.userType,
    });
    if (destination) {
      navigate(destination);
    }
  }, [passwordUpdated, authLoading, resolvingProfile, user?.userType, navigate]);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const validationError = validateNewPassword(password);
    if (validationError) {
      setError(validationError);
      setLoading(false);
      return;
    }

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();
      if (
        sessionError ||
        !session ||
        !session.expires_at ||
        session.expires_at * 1000 <= Date.now()
      ) {
        setReady(false);
        setError(
          "This account link or session has expired. Request a new email from your administrator or use password recovery on the sign-in page.",
        );
        return;
      }

      if (mfaRequired && factorId) {
        await verifyAuthenticator(session.user.id, factorId, totpCode.trim());
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        const resolution = resolveUpdatePasswordError(updateError);
        if (resolution.expired) {
          setReady(false);
        }
        if (resolution.requiresMfa) {
          try {
            const totpFactors = await listAuthenticators(session.user.id);
            setFactors(totpFactors);
            setFactorId(totpFactors[0]?.id ?? "");
            setMfaRequired(totpFactors.length > 0);
          } catch {
            setMfaRequired(false);
          }
        }
        setError(resolution.message);
      } else {
        setPasswordUpdated(true);
        if (!user) {
          setResolvingProfile(true);
          try {
            await retryProfile();
          } finally {
            setResolvingProfile(false);
          }
        }
      }
    } catch (caught: unknown) {
      if (caught instanceof Error && caught.message) {
        setError(caught.message);
      } else {
        setError("Unable to reach account services. Reconnect and try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-indigo-900/20 via-background to-background p-4">
      <Card className="w-full max-w-md glass-card border-border">
        <CardHeader className="space-y-2 text-center pb-8">
          <CardTitle className="text-2xl font-bold bg-gradient-to-r from-gray-900 to-gray-600 dark:from-white dark:to-zinc-400 bg-clip-text text-transparent">
            Set Your Password
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Create a password, then complete the normal sign-in and MFA checks.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {checking ? (
            <p>Checking account link…</p>
          ) : (
            !ready && (
              <p role="alert" className="mb-4 text-sm text-destructive-foreground">
                This account link is unavailable or has expired. Ask your
                administrator for a new account email, or use{" "}
                <Link className="underline" to="/login">
                  password recovery on the sign-in page
                </Link>
                .
              </p>
            )
          )}
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            {error && (
              <div role="alert" className="p-3 rounded-md bg-destructive/20 border border-destructive/50 text-destructive-foreground text-sm">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <label
                htmlFor="new-password"
                className="text-sm font-medium text-foreground/80"
              >
                New Password
              </label>
              <Input
                id="new-password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                disabled={!ready || checking || loading || passwordUpdated}
                className="bg-muted border-border"
              />
              <p className="text-xs text-muted-foreground">
                Minimum 8 characters; mix uppercase, lowercase, numbers, and symbols.
              </p>
            </div>
            {mfaRequired && factors.length > 0 && (
              <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3">
                {factors.length > 1 && (
                  <label className="block text-sm font-medium text-foreground/80">
                    Authenticator
                    <select
                      className="mt-1 block w-full rounded-md border border-border bg-background p-2 text-sm text-foreground"
                      value={factorId}
                      disabled={loading || passwordUpdated}
                      onChange={(e) => {
                        setFactorId(e.target.value);
                        setTotpCode("");
                      }}
                    >
                      {factors.map((factor) => (
                        <option key={factor.id} value={factor.id}>
                          {factor.friendly_name || "Authenticator"}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label
                  htmlFor="recovery-totp"
                  className="block text-sm font-medium text-foreground/80"
                >
                  Authenticator Code
                </label>
                <Input
                  id="recovery-totp"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  disabled={loading || passwordUpdated}
                  required
                  className="bg-muted border-border"
                />
              </div>
            )}
            <Button
              type="submit"
              className="w-full bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white border-0"
              disabled={loading || checking || !ready || passwordUpdated}
            >
              {passwordUpdated
                ? "Redirecting..."
                : loading
                  ? "Updating..."
                  : "Update Password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
