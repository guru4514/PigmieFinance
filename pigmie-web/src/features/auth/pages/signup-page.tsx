import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Button } from '@/shared/components/ui/button';
import { PiggyBank, ArrowRight, Building2, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/shared/lib/supabase';
import { apiClient } from '@/shared/lib/api-client';
import { GoogleIcon } from '@/shared/components/icons/google-icon';
import { useTranslation } from 'react-i18next';
import { useGoogleSignIn } from '@/shared/hooks/use-google-sign-in';
import { useAuth } from '@/shared/hooks/use-auth';

function extractSignupErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const data = (
      err as {
        response?: {
          data?: { error?: { message?: unknown }; message?: unknown };
        };
      }
    ).response?.data;
    const msg = data?.error?.message ?? data?.message;
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (Array.isArray(msg)) {
      const parts = msg.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      );
      if (parts.length > 0) return parts.join(', ');
    }
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function SignupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const googleEnabled = useGoogleSignIn();
  const { session, user } = useAuth();

  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [autoAdvancedUserId, setAutoAdvancedUserId] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [currency, setCurrency] = useState('INR');

  useEffect(() => {
    if (step === 3) return;
    if (user?.userType === 'staff') {
      navigate('/app/dashboard', { replace: true });
      return;
    }
    if (user?.userType === 'customer') {
      navigate('/portal/dashboard', { replace: true });
      return;
    }
    if (
      session &&
      user?.userType === 'unprovisioned' &&
      !awaitingConfirmation &&
      autoAdvancedUserId !== session.user.id
    ) {
      const sessionEmail = session.user.email?.trim() || '';
      const metaFullName =
        (typeof session.user.user_metadata?.full_name === 'string'
          ? session.user.user_metadata.full_name
          : '') ||
        (typeof session.user.user_metadata?.name === 'string'
          ? session.user.user_metadata.name
          : '');
      if (sessionEmail && !email) {
        setEmail(sessionEmail);
      }
      if (metaFullName.trim() && !adminFullName) {
        setAdminFullName(metaFullName.trim());
      }
      setAutoAdvancedUserId(session.user.id);
      if (step === 1) {
        setErrorMsg('');
        setStep(2);
      }
    }
  }, [session, user, step, email, adminFullName, awaitingConfirmation, autoAdvancedUserId, navigate]);

  const handleGoogleSignIn = async () => {
    if (!googleEnabled) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + '/signup',
        },
      });
      if (error) {
        setErrorMsg(error.message);
        setLoading(false);
      }
    } catch (err: unknown) {
      setErrorMsg(extractSignupErrorMessage(err, 'Failed to sign in with Google'));
      setLoading(false);
    }
  };

  const handleStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const { data, error } = awaitingConfirmation
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) {
        setAwaitingConfirmation(true);
        return;
      }
      setAwaitingConfirmation(false);
      setAutoAdvancedUserId(data.session.user.id);
      setStep(2);
    } catch (err: unknown) {
      setErrorMsg(extractSignupErrorMessage(err, 'Failed to create account'));
    } finally {
      setLoading(false);
    }
  };

  const handleStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    let activeUserId: string | null = null;
    try {
      const { data, error } = await supabase.auth.getSession();
      const activeSession = data.session;
      activeUserId = activeSession?.user?.id ?? null;
      const sessionEmail = activeSession?.user?.email?.trim() || '';
      if (
        error ||
        !activeSession ||
        !sessionEmail ||
        (email.trim() && sessionEmail.toLowerCase() !== email.trim().toLowerCase())
      ) {
        setAwaitingConfirmation(true);
        setStep(1);
        throw new Error(
          'Sign in with the email used for this setup before continuing. Your organization details are still here.',
        );
      }

      if (!adminFullName.trim()) {
        throw new Error('Please enter your full name.');
      }
      if (!orgName.trim()) {
        throw new Error('Please enter your organization name.');
      }

      await apiClient.post(
        '/organizations',
        {
          organizationName: orgName.trim(),
          adminFullName: adminFullName.trim(),
          adminEmail: sessionEmail,
          currency,
        },
        { expectedAuthUserId: activeSession.user.id },
      );
      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      setStep(3);
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'response' in err
          ? (err as { response?: { status?: number } }).response?.status
          : undefined;
      if (status === 401) {
        setAutoAdvancedUserId(activeUserId);
        setAwaitingConfirmation(true);
        setStep(1);
        setErrorMsg(
          'Your sign-in expired. Confirm your email and sign in again to continue setup. Your organization details are still here.',
        );
      } else {
        setErrorMsg(extractSignupErrorMessage(err, 'Failed to provision organization'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUseDifferentAccount = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await supabase.auth.signOut();
      setEmail('');
      setPassword('');
      setAwaitingConfirmation(false);
      setAutoAdvancedUserId(null);
      setStep(1);
    } catch (err: unknown) {
      setErrorMsg(extractSignupErrorMessage(err, 'Failed to sign out'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-background dark:bg-[#0a0a0a] relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-primary/20 blur-[120px]" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-emerald-500/20 blur-[120px]" />

      <div className="w-full max-w-md z-10">
        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center shadow-lg shadow-primary/25">
            <PiggyBank className="text-primary-foreground w-6 h-6" />
          </div>
          <span className="text-2xl font-bold tracking-tight text-foreground">Pigmie</span>
        </div>

        <Card className="glassmorphism bg-card border-border shadow-2xl backdrop-blur-xl">
          <CardHeader>
            <CardTitle className="text-xl">
              {step === 1 && 'Create your account'}
              {step === 2 && 'Setup your organization'}
              {step === 3 && "You're all set!"}
            </CardTitle>
            <CardDescription>
              {step === 1 && 'Enter your email below to create your account'}
              {step === 2 && 'Tell us a bit about your MFI or collection agency'}
              {step === 3 && 'Your organization has been provisioned'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {step === 1 && (
              <>
                <form onSubmit={handleStep1} className="space-y-4">
                  {awaitingConfirmation && (
                    <p role="status" className="text-sm text-muted-foreground rounded-md border border-border bg-muted/60 p-3">
                      Check your inbox and confirm your email first. Then return here and continue with the same email and password. If you already confirmed your account, continue setup below.
                    </p>
                  )}
                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3 rounded-md bg-destructive/15 border border-destructive/40 text-red-700 dark:text-red-300 text-sm font-medium"
                    >
                      {errorMsg}
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="fullName">{t('customers.fullName')}</Label>
                    <Input
                      id="fullName"
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      placeholder="John Doe"
                      required
                      className="bg-background/50"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">{t('staff.email')}</Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="m@example.com"
                      required
                      className="bg-background/50"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password">{t('auth.password')}</Label>
                    <Input
                      id="password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="bg-background/50"
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading
                      ? 'Please wait...'
                      : awaitingConfirmation
                        ? 'I confirmed my email — continue setup'
                        : 'Continue'}
                    {!loading && <ArrowRight className="w-4 h-4 ml-2" />}
                  </Button>
                </form>
                {!awaitingConfirmation && (
                  <Button
                    type="button"
                    variant="link"
                    disabled={loading}
                    onClick={() => setAwaitingConfirmation(true)}
                  >
                    Already have a confirmed account? Continue setup
                  </Button>
                )}

                {googleEnabled && (
                  <>
                    <div className="flex items-center my-4 gap-3">
                      <div className="flex-1 border-t border-border" />
                      <span className="text-xs uppercase text-muted-foreground">or</span>
                      <div className="flex-1 border-t border-border" />
                    </div>

                    <Button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={loading}
                      className="w-full bg-white hover:bg-zinc-100 text-zinc-900 font-medium border border-border shadow-sm transition-colors flex items-center justify-center gap-2"
                    >
                      <GoogleIcon className="w-5 h-5 shrink-0" />
                      Sign in with Google
                    </Button>
                  </>
                )}
              </>
            )}

            {step === 2 && (
              <form onSubmit={handleStep2} className="space-y-4">
                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3 rounded-md bg-destructive/15 border border-destructive/40 text-red-700 dark:text-red-300 text-sm font-medium"
                  >
                    {errorMsg}
                  </div>
                )}
                {(session?.user?.email || email) && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                    <span className="truncate">
                      Signed in as <strong className="text-foreground">{session?.user?.email || email}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleUseDifferentAccount}
                      disabled={loading}
                      className="text-primary hover:underline shrink-0"
                    >
                      Switch account
                    </button>
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="step2-fullName">{t('customers.fullName')}</Label>
                  <Input
                    id="step2-fullName"
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    placeholder="John Doe"
                    required
                    className="bg-background/50"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="orgName">{t('auth.orgName')}</Label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="orgName"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Acme Finance Ltd"
                      required
                      className="pl-9 bg-background/50"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="currency">Base Currency</Label>
                  <select
                    id="currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="INR">INR (₹) - Indian Rupee</option>
                    <option value="USD">USD ($) - US Dollar</option>
                    <option value="KES">KES (KSh) - Kenyan Shilling</option>
                  </select>
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? 'Provisioning...' : 'Complete Setup'}
                </Button>
              </form>
            )}

            {step === 3 && (
              <div className="flex flex-col items-center justify-center py-6 space-y-4">
                <div className="w-16 h-16 bg-emerald-500/20 rounded-full flex items-center justify-center mb-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
                </div>
                <h3 className="text-xl font-medium">Provisioning Complete</h3>
                <p className="text-center text-sm text-muted-foreground">
                  Your workspace is ready. You can now invite staff and start managing collections.
                </p>
                <Button
                  className="w-full mt-4"
                  onClick={() => {
                    window.location.href = '/app/dashboard';
                  }}
                >
                  Go to Dashboard
                </Button>
              </div>
            )}
          </CardContent>

          {step === 1 && (
            <CardFooter className="flex justify-center border-t border-border/50 pt-4">
              <div className="text-sm text-muted-foreground">
                Already have an account?{' '}
                <Link to="/login" className="text-primary hover:underline">
                  Log in
                </Link>
              </div>
            </CardFooter>
          )}
        </Card>
      </div>
    </div>
  );
}
