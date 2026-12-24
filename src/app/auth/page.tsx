import AuthBox from '@/components/AuthBox';
import { isEmailVerificationRequired } from '@/lib/auth-config';

export default async function AuthPage({ searchParams }: { searchParams: Promise<{ mode?: string | string[] }> }) {
  const params = await searchParams;
  const initialMode = params.mode === 'register' ? 'register' : 'login';
  const googleOAuthAvailable = Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
  return <AuthBox initialMode={initialMode} googleOAuthAvailable={googleOAuthAvailable} emailVerificationRequired={isEmailVerificationRequired()} />;
}
