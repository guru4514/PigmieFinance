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

export function UpdatePasswordPage() {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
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

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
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
      const { error } = await supabase.auth.updateUser({
        password: password,
      });

      if (error) {
        setError(
          "The password could not be updated. Check the password requirements or request a new account email if the link has expired.",
        );
      } else {
        navigate("/app/dashboard");
      }
    } catch {
      setError("Unable to reach account services. Reconnect and try again.");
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
              <p role="alert">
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
              <div className="p-3 rounded-md bg-destructive/20 border border-destructive/50 text-destructive-foreground text-sm">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground/80">
                New Password
              </label>
              <Input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={!ready || checking || loading}
                className="bg-muted border-border"
              />
            </div>
            <Button
              type="submit"
              className="w-full bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-foreground border-0"
              disabled={loading || checking || !ready}
            >
              {loading ? "Updating..." : "Update Password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
