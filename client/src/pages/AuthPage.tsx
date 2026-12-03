import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

const LoginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().optional(),
});

type AuthFormValues = z.infer<typeof LoginSchema>;

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [errorMsg, setErrorMsg] = useState('');
  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AuthFormValues>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: '', password: '', name: '' },
  });

  const onSubmit = async (values: AuthFormValues) => {
    setErrorMsg('');
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email: values.email, password: values.password }
          : {
              email: values.email,
              password: values.password,
              name: values.name || 'Studio Operator',
            };
      const { data } = await api.post(endpoint, payload);
      setSession(data.token, data.user);
      navigate('/');
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] flex items-center justify-center p-4">
      <Card className="w-full max-w-md border-zinc-800 bg-[#111114]">
        <CardHeader className="space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600/20 border border-indigo-500/30 text-indigo-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">Intelligent Web Scraping Studio</CardTitle>
              <CardDescription>
                {mode === 'login'
                  ? 'Sign in to access authorized scraping pipelines'
                  : 'Create an operator account'}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Full Name</Label>
                <Input id="name" placeholder="Studio Architect" {...register('name')} />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="admin@scrapingstudio.local"
                {...register('email')}
              />
              {errors.email && <p className="text-xs text-red-400">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••••••"
                {...register('password')}
              />
              {errors.password && (
                <p className="text-xs text-red-400">{errors.password.message}</p>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </Button>

            <div className="flex items-center justify-between pt-2 text-xs text-zinc-400">
              <button
                type="button"
                className="hover:text-zinc-200 underline underline-offset-4"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setErrorMsg('');
                }}
              >
                {mode === 'login' ? 'Need an account? Register' : 'Already registered? Sign in'}
              </button>

              {mode === 'login' && import.meta.env.DEV && (
                <button
                  type="button"
                  className="text-indigo-400 hover:text-indigo-300"
                  onClick={() => {
                    setValue('email', 'admin@scrapingstudio.local');
                    setValue('password', 'StudioAdmin!2026');
                  }}
                >
                  Fill Seeded Admin
                </button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
