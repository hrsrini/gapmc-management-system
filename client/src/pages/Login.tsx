import { useState } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { Leaf } from 'lucide-react';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { resolveAppHomeHref } from '@shared/nav-sidebar-hidden';

export default function Login() {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaEnrolled, setMfaEnrolled] = useState(true);
  const [mfaCode, setMfaCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const result = await login(loginId, password, mfaRequired ? mfaCode : undefined);
    if (result.ok) {
      if (result.forcePasswordChange) {
        toast({
          title: 'Password change required',
          description: 'You must set a new password before continuing.',
        });
        window.location.href = '/change-password';
        return;
      }
      if (result.needsLocationSelection) {
        toast({
          title: 'Select Active Login Location',
          description: 'Choose the location for this session to continue.',
        });
        window.location.href = '/select-location';
        return;
      }
      toast({
        title: 'Welcome back!',
        description: 'You have successfully signed in.',
      });
      try {
        const cfgRes = await fetch('/api/system/config', { credentials: 'include' });
        const cfg = cfgRes.ok ? ((await cfgRes.json()) as Record<string, string>) : undefined;
        window.location.href = resolveAppHomeHref(cfg?.ui_sidebar_hidden_hrefs_json);
      } catch {
        window.location.href = '/dashboard';
      }
    } else {
      if (result.mfaRequired) {
        setMfaRequired(true);
        setMfaEnrolled(Boolean(result.mfaEnrolled));
        toast({
          title: 'MFA required',
          description: result.mfaMessage ?? (result.mfaEnrolled ? 'Enter your authenticator code.' : 'Complete MFA enrollment to continue.'),
          variant: 'destructive',
        });
        setIsLoading(false);
        return;
      }
      toast({
        title: (result.error ?? '').toLowerCase().includes('login failed') ? 'Login failed' : 'Invalid credentials',
        description:
          result.error ??
          'Invalid email/username or password. Try full email or the part before @ (e.g. admin).',
        variant: 'destructive',
      });
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-8">
        <div className="flex flex-col items-center space-y-4">
          <div className="flex items-center justify-center w-20 h-20 rounded-xl bg-primary text-primary-foreground shadow-lg">
            <span className="text-4xl font-bold">G</span>
          </div>
          <div className="text-center">
            <h1 className="text-2xl font-bold text-foreground flex items-center justify-center gap-2">
              <Leaf className="h-6 w-6 text-accent" />
              Goa APMC
            </h1>
            <p className="text-muted-foreground mt-1">
              Agricultural Marketing Board Management System
            </p>
          </div>
        </div>

        <Card className="border-border shadow-lg">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-xl text-center">Sign In</CardTitle>
            <CardDescription className="text-center">
              {mfaRequired ? 'Enter your MFA code to continue.' : 'Enter your credentials to access the system.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="login">Email or username</Label>
                <Input
                  id="login"
                  type="text"
                  autoComplete="username"
                  placeholder="e.g. admin@gapmc.local or admin"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  required
                  data-testid="input-username"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  data-testid="input-password"
                />
              </div>
              {mfaRequired && (
                <div className="space-y-2">
                  <Label>MFA code</Label>
                  {mfaEnrolled ? (
                    <div className="flex justify-center">
                      <InputOTP maxLength={6} value={mfaCode} onChange={setMfaCode}>
                        <InputOTPGroup>
                          {Array.from({ length: 6 }).map((_, i) => (
                            <InputOTPSlot key={i} index={i} />
                          ))}
                        </InputOTPGroup>
                      </InputOTP>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      MFA enrollment is required for your role. Ask a System Administrator to complete setup (or use the new MFA setup endpoint).
                    </p>
                  )}
                </div>
              )}
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="remember"
                  checked={rememberMe}
                  onCheckedChange={(checked) => setRememberMe(checked as boolean)}
                  data-testid="checkbox-remember"
                />
                <Label htmlFor="remember" className="text-sm font-normal cursor-pointer">
                  Remember me
                </Label>
              </div>
              <Button
                type="submit"
                className="w-full bg-slate-900 hover:bg-slate-800 text-white"
                disabled={isLoading}
                data-testid="button-signin"
              >
                {isLoading ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          &copy; 2026 Goa Agricultural Marketing Board
        </p>
      </div>
    </div>
  );
}
