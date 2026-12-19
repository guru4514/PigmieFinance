import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import axios from 'axios';
import { apiClient } from '@/shared/lib/api-client';
import { supabase } from '@/shared/lib/supabase';

import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Save, Building2, Bell, ShieldCheck, Loader2, KeyRound, Smartphone, LogOut, Mail, MessageSquare, Info } from 'lucide-react';
import { useAuth } from '@/shared/hooks/use-auth';
import { RoleGate } from '@/shared/components/auth/role-gate';
import { useTranslation } from 'react-i18next';
import { LoadingSpinner } from '@/shared/components/ui/loading-spinner';
import {
  buildOrganizationUpdatePayload,
  buildPasswordResetRedirect,
  executeGlobalSignOut,
  organizationProfileSchema,
  type OrganizationProfileFormValues,
  type OrganizationUpdatePayload,
} from '../lib/settings-contract';

function extractErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: { message?: unknown }; message?: unknown } | undefined;
    const msg = data?.error?.message ?? data?.message;
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (Array.isArray(msg)) {
      const parts = msg.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      if (parts.length > 0) return parts.join(', ');
    }
    return fallback;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function SettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isMfaVerified } = useAuth();
  const [activeTab, setActiveTab] = useState<'organization' | 'notifications' | 'security'>('organization');
  const [sendingReset, setSendingReset] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const queryClient = useQueryClient();

  const handleResetPassword = async () => {
    setSendingReset(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const email = session?.user?.email;
      if (!email) {
        toast.error('No email found for current session');
        return;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: buildPasswordResetRedirect(window.location.origin),
      });
      if (error) throw error;
      toast.success('Password reset email sent! Check your inbox.');
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, 'Failed to send reset email'));
    } finally {
      setSendingReset(false);
    }
  };

  const handleGlobalSignOut = async () => {
    setSigningOutAll(true);
    try {
      await executeGlobalSignOut((options) => supabase.auth.signOut(options));
      queryClient.clear();
      toast.success('Signed out from all sessions');
      navigate('/login', { replace: true });
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, 'Failed to sign out of all sessions'));
    } finally {
      setSigningOutAll(false);
    }
  };

  const { data: orgData, isLoading } = useQuery({
    queryKey: ['organization', 'me'],
    queryFn: async () => {
      const res = await apiClient.get('/organizations/me');
      return res.data;
    },
  });

  const { register, handleSubmit, reset, formState: { errors } } = useForm<OrganizationProfileFormValues>({
    resolver: zodResolver(organizationProfileSchema),
    defaultValues: {
      name: '',
      contactEmail: '',
      contactPhone: '',
    },
  });

  useEffect(() => {
    if (orgData) {
      reset({
        name: orgData.name || '',
        contactEmail: orgData.contactEmail || '',
        contactPhone: orgData.contactPhone || '',
      });
    }
  }, [orgData, reset]);

  const updateMutation = useMutation({
    mutationFn: async (data: OrganizationUpdatePayload) => {
      const res = await apiClient.patch('/organizations/me', data);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Organization settings updated successfully');
      queryClient.invalidateQueries({ queryKey: ['organization', 'me'] });
    },
    onError: (error: unknown) => {
      toast.error(extractErrorMessage(error, 'Failed to update organization'));
    },
  });

  const onSubmit = (data: OrganizationProfileFormValues) => {
    updateMutation.mutate(buildOrganizationUpdatePayload(data));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground"> {t('settings.title')} </h1>
        <p className="text-muted-foreground mt-2">
          Manage your platform preferences and configuration.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-3">
          <nav className="flex flex-col space-y-1">
            <Button
              variant={activeTab === 'organization' ? 'secondary' : 'ghost'}
              className={`justify-start gap-2 ${activeTab !== 'organization' ? 'hover:bg-muted' : ''}`}
              onClick={() => setActiveTab('organization')}
            >
              <Building2 className="h-4 w-4" />
              Organization
            </Button>
            <Button
              variant={activeTab === 'notifications' ? 'secondary' : 'ghost'}
              className={`justify-start gap-2 ${activeTab !== 'notifications' ? 'hover:bg-muted' : ''}`}
              onClick={() => setActiveTab('notifications')}
            >
              <Bell className="h-4 w-4" />
              Notifications
            </Button>
            <Button
              variant={activeTab === 'security' ? 'secondary' : 'ghost'}
              className={`justify-start gap-2 ${activeTab !== 'security' ? 'hover:bg-muted' : ''}`}
              onClick={() => setActiveTab('security')}
            >
              <ShieldCheck className="h-4 w-4" />
              Security
            </Button>
          </nav>
        </div>

        <div className="md:col-span-9 space-y-6">
          {activeTab === 'organization' && (
            <Card className="border-border bg-card backdrop-blur-xl">
              <CardHeader>
                <CardTitle> {t('settings.organizationProfile')} </CardTitle>
                <CardDescription>
                  Update your company details and basic information.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="flex justify-center p-8">
                    <LoadingSpinner className="w-8 h-8 text-primary" />
                  </div>
                ) : (
                  <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <div className="space-y-2">
                      <label htmlFor="org-name" className="text-sm font-medium text-foreground">{t('auth.orgName')}</label>
                      <Input
                        id="org-name"
                        {...register('name')}
                        className="bg-muted border-border"
                      />
                      {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="org-support-email" className="text-sm font-medium text-foreground">Support Email</label>
                      <Input
                        id="org-support-email"
                        {...register('contactEmail')}
                        type="email"
                        className="bg-muted border-border"
                      />
                      {errors.contactEmail && <p className="text-sm text-destructive">{errors.contactEmail.message}</p>}
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="org-contact-phone" className="text-sm font-medium text-foreground">Contact Number</label>
                      <Input
                        id="org-contact-phone"
                        {...register('contactPhone')}
                        type="tel"
                        className="bg-muted border-border"
                      />
                      {errors.contactPhone && <p className="text-sm text-destructive">{errors.contactPhone.message}</p>}
                    </div>

                    <div className="pt-4 flex justify-end">
                      <RoleGate allowedRoles={['org_admin']}>
                        <Button type="submit" disabled={updateMutation.isPending} className="gap-2">
                          {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                          Save Changes
                        </Button>
                      </RoleGate>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>
          )}

          {activeTab === 'notifications' && (
            <Card className="border-border bg-card backdrop-blur-xl">
              <CardHeader>
                <CardTitle> {t('settings.notifications')} </CardTitle>
                <CardDescription>
                  Server-managed delivery channels and in-app notification status.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border bg-muted/60 p-4 flex items-start gap-3">
                  <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <p className="font-medium text-foreground">Managed on the API Server</p>
                    <p className="text-muted-foreground">
                      Email and SMS providers are configured exclusively on the API server and are suppressed in staging environments. Provider credentials and alert settings are never stored in browser storage.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-border rounded-lg border border-border">
                  <div className="flex items-center justify-between p-4 gap-4">
                    <div className="flex items-start gap-3">
                      <Bell className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-sm font-medium text-foreground">In-App Notifications</h3>
                        <p className="text-xs text-muted-foreground">
                          Collection alerts, approvals, and system updates remain available in the header notification bell.
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 shrink-0">
                      Enabled
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-4 gap-4">
                    <div className="flex items-start gap-3">
                      <Mail className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-sm font-medium text-foreground">Email Delivery</h3>
                        <p className="text-xs text-muted-foreground">
                          Configured exclusively on the API server and authentication service (suppressed in staging).
                        </p>
                      </div>
                    </div>
                    <Badge variant="secondary" className="shrink-0">
                      Server-managed
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-4 gap-4">
                    <div className="flex items-start gap-3">
                      <MessageSquare className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-sm font-medium text-foreground">SMS Provider</h3>
                        <p className="text-xs text-muted-foreground">
                          Provider routing, sender ID, and credentials are configured exclusively on the API server (suppressed in staging).
                        </p>
                      </div>
                    </div>
                    <Badge variant="secondary" className="shrink-0">
                      Server-managed
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === 'security' && (
            <Card className="border-border bg-card backdrop-blur-xl">
              <CardHeader>
                <CardTitle>Security</CardTitle>
                <CardDescription>
                  Manage your organization&apos;s security preferences.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-8">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-medium text-foreground flex items-center gap-2">
                      <KeyRound className="h-5 w-5 text-primary" /> Password
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">Change your account password.</p>
                  </div>
                  <Button
                    onClick={handleResetPassword}
                    disabled={sendingReset}
                    variant="outline"
                    className="border-border hover:bg-muted gap-2"
                  >
                    {sendingReset && <Loader2 className="h-4 w-4 animate-spin" />}
                    Send Password Reset Email
                  </Button>
                </div>

                <div className="h-px bg-border" />

                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-medium text-foreground flex items-center gap-2">
                      <Smartphone className="h-5 w-5 text-primary" /> Two-Factor Authentication (2FA)
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">Add an extra layer of security to your account.</p>
                  </div>

                  <p className="text-sm text-muted-foreground">{isMfaVerified ? 'Your authenticator is verified for this session. Authenticator checks are required for staff access.' : 'Verify your authenticator to continue.'}</p>
                  <p className="text-xs text-muted-foreground">To replace a lost authenticator, contact your organization administrator for account recovery.</p>
                </div>

                <div className="h-px bg-border" />

                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-medium text-foreground flex items-center gap-2">
                      <LogOut className="h-5 w-5 text-primary" /> Active Sessions
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Revoke all active login sessions across your browsers and devices.
                    </p>
                  </div>
                  <Button
                    onClick={handleGlobalSignOut}
                    disabled={signingOutAll}
                    variant="destructive"
                    className="gap-2"
                  >
                    {signingOutAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                    {signingOutAll ? 'Signing out...' : 'Sign out all sessions'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
