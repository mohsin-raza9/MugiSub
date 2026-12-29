import AuthBox from '@/components/AuthBox';
import { isEmailVerificationRequired } from '@/lib/auth-config';
import { getGoogleOAuthErrorMessage } from '@/lib/google-oauth';

export default async function AuthPage({ searchParams }: { searchParams: Promise<{ mode?: string | string[]; error?: string | string[]; oauthError?: string | string[]; googleLinked?: string | string[] }> }) {
  const params = await searchParams;
  const initialMode = params.mode === 'register' ? 'register' : 'login';
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  const oauthParams = new URLSearchParams();
  for (const key of ['error', 'oauthError'] as const) {
    const value = first(params[key]);
    if (value) oauthParams.set(key, value);
  }
  const initialOAuthError = getGoogleOAuthErrorMessage(oauthParams) || '';
  const initialGoogleLinked = first(params.googleLinked) === '1';
  const googleOAuthAvailable = Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
  return <AuthBox initialMode={initialMode} initialOAuthError={initialOAuthError} initialGoogleLinked={initialGoogleLinked} googleOAuthAvailable={googleOAuthAvailable} emailVerificationRequired={isEmailVerificationRequired()} />;
}
