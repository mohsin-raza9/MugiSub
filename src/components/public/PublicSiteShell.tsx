'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useEffect, useId, useState } from 'react';
import { ArrowRight, ArrowUpRight, Globe, LayoutDashboard, LogOut, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { getSafeInternalRedirect } from '@/lib/safe-redirect';
import { useAnimeStore } from '@/store/animeStore';

export const categories = ['Anime', 'Movies', 'Dramas', 'Series'] as const;
export const PublicLanguageContext = createContext<'en' | 'ur'>('en');

export function GlobalSearch({ large = false }: { large?: boolean }) {
  const id = useId();
  return <form action="/" className={`ms-search ${large ? 'ms-search-large' : ''}`} role="search">
    <Search size={20} aria-hidden="true" />
    <label className="sr-only" htmlFor={id}>Search titles</label>
    <input id={id} name="q" type="search" placeholder="Search for a title…" maxLength={200} />
    <button type="submit" aria-label="Search titles">{large && <span>Search</span>}<ArrowUpRight size={20} /></button>
  </form>;
}

export default function PublicSiteShell({ children, legacy }: { children: React.ReactNode; legacy: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const refreshCatalogue = useAnimeStore((state) => state.fetchAnimes);
  const isPublic = pathname === '/' || pathname === '/titles' || pathname === '/about' || pathname === '/contact' || pathname === '/profile' || pathname.startsWith('/anime/');
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<'en' | 'ur'>('en');
  const [dark, setDark] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authActionError, setAuthActionError] = useState('');
  const [selectedAuthMode, setSelectedAuthMode] = useState<'login' | 'register' | null>(null);
  const [hoveredAuthMode, setHoveredAuthMode] = useState<'login' | 'register' | null>(null);
  useEffect(() => { const saved = localStorage.getItem('mugisub-public-language'); if (saved === 'ur') queueMicrotask(() => setLanguage('ur')); }, []);
  useEffect(() => { if (!isPublic) return; document.documentElement.lang = language; document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr'; localStorage.setItem('mugisub-public-language', language); return () => { document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr'; }; }, [isPublic, language]);
  useEffect(() => { document.documentElement.classList.toggle('ms-dark-mode', isPublic && dark); return () => document.documentElement.classList.remove('ms-dark-mode'); }, [isPublic, dark]);
  useEffect(() => {
    const refresh = () => { void refreshCatalogue(); };
    window.addEventListener('mugisub-catalogue-invalidated', refresh);
    return () => window.removeEventListener('mugisub-catalogue-invalidated', refresh);
  }, [refreshCatalogue]);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);
  const isAdmin = session?.user?.role === 'Developer' || session?.user?.role === 'SuperAdmin';
  const queryAuthMode = searchParams.get('mode');
  const activeAuthMode = queryAuthMode === 'register' || queryAuthMode === 'login' ? queryAuthMode : selectedAuthMode;
  const authStyleSwapped = (hoveredAuthMode ?? activeAuthMode) === 'login';
  const authHref = (mode: 'login' | 'register') => {
    const currentQuery = searchParams.toString();
    const destination = getSafeInternalRedirect(`${pathname}${currentQuery ? `?${currentQuery}` : ''}`, 'https://mugisub.local');
    const params = new URLSearchParams({ mode });
    if (destination !== '/') params.set('redirect', destination);
    return `/auth?${params.toString()}`;
  };
  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setAuthActionError('');
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error('Sign out failed');
      router.refresh();
    } catch {
      setAuthActionError('Sign out failed. Please try again.');
    } finally {
      setSigningOut(false);
      setOpen(false);
    }
  };
  if (pathname.startsWith('/admin')) return null;
  if (pathname === '/auth' || pathname === '/verify-email' || pathname === '/reset-password') return <>{children}</>;
  if (!isPublic) return legacy;
  return <PublicLanguageContext.Provider value={language}><div className="ms-site" data-page={pathname === '/profile' ? 'profile' : undefined} data-language={language} data-theme={dark ? 'mugisub-dark' : 'mugisub-light'}>
    <a className="ms-skip" href="#main-content">Skip to content</a>
    <header className="ms-header">
      <div className="ms-header-inner">
        <Link href="/" className="ms-brand" aria-label="MugiSub home" onClick={() => setOpen(false)}>

          <img className="ms-brand-light" src="/logo-small.svg" alt="MugiSub" width="500" height="70" />
          <img className="ms-brand-dark" src="/logo-footer.svg" alt="" aria-hidden="true" width="500" height="70" />
          <span className="ms-brand-caption">A little closer to the story.</span>
        </Link>
        <nav className="ms-desktop-nav" aria-label="Main navigation"><Link href="/" aria-current={pathname === '/' ? 'page' : undefined}>Home</Link><Link href="/titles" aria-current={pathname === '/titles' ? 'page' : undefined}>Catalog</Link><Link href="/about" aria-current={pathname === '/about' ? 'page' : undefined}>About</Link><Link href="/contact" aria-current={pathname === '/contact' ? 'page' : undefined}>Contact</Link></nav>
        <div className="ms-header-controls">
          <label className="ms-language-control"><Globe size={16} strokeWidth={1.75} aria-hidden="true" /><span className="sr-only">Website language</span><select aria-label="Website language" value={language} onChange={event => setLanguage(event.target.value as 'en' | 'ur')}><option value="en">English</option><option value="ur">اردو</option></select></label>
          <button className="ms-theme-button" type="button" aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} aria-pressed={dark} onClick={() => setDark(value => !value)}><Moon size={16} aria-hidden="true" /><Sun size={16} aria-hidden="true" /></button>
          <span className="ms-nav-divider" aria-hidden="true" />
          {!sessionPending && <div className="ms-auth-actions">
            {session ? <>
              {isAdmin ? <Link className="ms-auth-primary" href="/admin"><LayoutDashboard size={16} aria-hidden="true" />Dashboard</Link> : <Link className="ms-auth-primary ms-profile-link" href="/profile" aria-label="Open profile dashboard" title="Open profile dashboard"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.25" fill="none" stroke="currentColor" strokeWidth="1.75" /><circle cx="12" cy="9" r="3" fill="none" stroke="currentColor" strokeWidth="1.75" /><path d="M6.9 18.2c.9-2.2 2.8-3.3 5.1-3.3s4.2 1.1 5.1 3.3" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg></Link>}
              <button className="ms-auth-logout" type="button" onClick={() => void signOut()} disabled={signingOut} aria-label="Sign out" title={signingOut ? 'Signing out…' : 'Sign out'}><LogOut size={17} aria-hidden="true" /></button>
            </> : <>
              <Link className={`ms-auth-login${authStyleSwapped ? ' ms-auth-primary' : ''}`} href={authHref('login')} onMouseEnter={() => setHoveredAuthMode('login')} onMouseLeave={() => setHoveredAuthMode(null)} onFocus={() => setHoveredAuthMode('login')} onBlur={() => setHoveredAuthMode(null)} onClick={() => setSelectedAuthMode('login')}>Sign in</Link>
              <Link className={`ms-auth-signup${authStyleSwapped ? '' : ' ms-auth-primary'}`} href={authHref('register')} onMouseEnter={() => setHoveredAuthMode('register')} onMouseLeave={() => setHoveredAuthMode(null)} onFocus={() => setHoveredAuthMode('register')} onBlur={() => setHoveredAuthMode(null)} onClick={() => setSelectedAuthMode('register')}>Sign up</Link>
            </>}
          </div>}
          <button className="ms-menu-button" type="button" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
        </div>
      </div>
      {authActionError && <p className="ms-nav-action-error" role="alert">{authActionError}</p>}
      {open && <nav id="mobile-navigation" className="ms-mobile-nav" aria-label="Mobile navigation">
        <Link href="/" onClick={() => setOpen(false)}>Home <ArrowUpRight size={16} /></Link><Link href="/titles" onClick={() => setOpen(false)}>Catalog <ArrowUpRight size={16} /></Link><Link href="/about" onClick={() => setOpen(false)}>About <ArrowUpRight size={16} /></Link><Link href="/contact" onClick={() => setOpen(false)}>Contact <ArrowUpRight size={16} /></Link>
        {!sessionPending && (session ? <>
          {isAdmin && <Link href="/admin" onClick={() => setOpen(false)}><span>Dashboard</span><LayoutDashboard size={16} /></Link>}
          <button className="ms-mobile-signout" type="button" onClick={() => void signOut()} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}<LogOut size={16} /></button>
        </> : <div className="ms-mobile-auth"><Link className={authStyleSwapped ? 'ms-auth-primary' : ''} href={authHref('login')} onClick={() => { setSelectedAuthMode('login'); setOpen(false); }}>Sign in</Link><Link className={authStyleSwapped ? '' : 'ms-auth-primary'} href={authHref('register')} onClick={() => { setSelectedAuthMode('register'); setOpen(false); }}>Sign up</Link></div>)}
      </nav>}
    </header>
    <main id="main-content" className="ms-main">{children}</main>
    <footer className="ms-footer"><div className="ms-footer-inner"><div className="ms-footer-intro"><Link href="/" className="ms-footer-brand"><img src="/logo-footer.svg" alt="MugiSub" width="500" height="70" /></Link><p>{language === 'ur' ? 'ہر کہانی کے الفاظ آپ کے قریب۔' : 'Find the words that bring every story closer.'}</p></div><nav aria-label="Discover"><strong>{language === 'ur' ? 'دریافت' : 'Discover'}</strong><Link href="/">{language === 'ur' ? 'ہوم' : 'Home'}</Link><Link href="/#catalogue">{language === 'ur' ? 'عنوانات دیکھیں' : 'Browse titles'}</Link><Link href="/?sort=recent#catalogue">{language === 'ur' ? 'تازہ عنوانات' : 'Latest additions'}</Link><Link href="/about">About</Link><Link href="/contact">Contact</Link></nav><nav aria-label="Categories"><strong>{language === 'ur' ? 'اقسام' : 'Explore'}</strong>{categories.map(category => <Link key={category} href={`/?category=${category}#catalogue`}>{category}</Link>)}</nav><nav aria-label="Help"><strong>{language === 'ur' ? 'سب ٹائٹلز' : 'About subtitles'}</strong><Link href="/#how-it-works">{language === 'ur' ? 'یہ کیسے کام کرتا ہے' : 'How it works'}</Link><Link href="/#faq">{language === 'ur' ? 'عام سوالات' : 'Frequently asked questions'}</Link></nav></div><div className="ms-footer-bottom">{language === 'ur' ? 'سب ٹائٹلز کے ساتھ کہانیاں مزید قریب آتی ہیں۔' : 'Stories travel further with subtitles.'} <span>© {new Date().getFullYear()} MugiSub. All rights reserved.</span></div></footer>
  </div></PublicLanguageContext.Provider>;
}
