import './auth-page.css';
import Link from 'next/link';

export default function AuthPageLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mugi-auth">
      <div className="mugi-auth-layout">
        <section className="mugi-auth-story" aria-label="About MugiSub">
          <p className="mugi-auth-eyebrow">EVERY STORY, A LITTLE CLOSER</p>
          <h2>Find the words that bring every story closer.</h2>
          <p>Discover titles and subtitles for the stories you love.</p>
          <span className="mugi-auth-story-mark" aria-hidden="true">字幕</span>
        </section>
        <main className="mugi-auth-card">
          <Link className="mugi-auth-brand" href="/" aria-label="MugiSub home">
            <img src="/logo-small.svg" alt="MugiSub" width="500" height="70" />
          </Link>
          {children}
        </main>
      </div>
    </div>
  );
}
