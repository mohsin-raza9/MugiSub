'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import styles from '@/app/profile/dashboard.module.css';

export default function DashboardSignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error('Sign out failed');
      router.replace('/auth');
      router.refresh();
    } catch {
      setError('Could not sign out. Please try again.');
      setPending(false);
    }
  }

  return <div className={styles.signOutWrap}>
    <button className={styles.secondaryButton} type="button" onClick={() => void signOut()} disabled={pending}><LogOut size={17} aria-hidden="true" />{pending ? 'Signing out…' : 'Sign out'}</button>
    {error && <p role="alert" className={styles.actionError}>{error}</p>}
  </div>;
}
