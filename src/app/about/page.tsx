import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Captions, Film, Globe2, Heart, Languages, Search, ShieldCheck, Sparkles, Target } from 'lucide-react';

export const metadata: Metadata = {
  title: 'About MugiSub',
  description: 'Learn how MugiSub helps viewers find subtitles for movies, TV series, dramas, and anime.',
};

const steps = [
  { icon: Search, title: 'Find a title', text: 'Search the catalogue or browse movies, TV series, dramas, and anime.' },
  { icon: Languages, title: 'Choose a subtitle', text: 'Look through available episodes, languages, formats, and versions.' },
  { icon: Captions, title: 'Download and watch', text: 'Download the subtitle file that fits your video and open it in your player.' },
];

const principles = [
  { icon: Globe2, title: 'Stories across languages', text: 'Language choices make it easier to follow the stories you love.' },
  { icon: Sparkles, title: 'Clear catalogue details', text: 'Titles, seasons, episodes, and subtitle versions are organised so you can find the right file.' },
  { icon: ShieldCheck, title: 'Useful file information', text: 'See the language, format, and verification status before you download.' },
  { icon: Heart, title: 'Made for viewers', text: 'Simple browsing keeps the focus on finding a subtitle and getting back to the story.' },
];

export default function AboutPage() {
  return <div className="ms-info-page">
    <Link className="ms-info-back" href="/"><ArrowLeft size={17} aria-hidden="true" /> Back to home</Link>
    <header className="ms-info-intro">
      <span className="ms-info-kicker">THE STORY BEHIND MUGISUB</span>
      <h1>Stories feel closer<br /><em>when every word lands.</em></h1>
      <p>MugiSub is a place to discover subtitles for movies, TV series, dramas, and anime. Find a title, explore its available languages and episodes, then choose the file that suits your watch.</p>
    </header>
    <section className="ms-info-card ms-about-mission" aria-labelledby="about-mission">
      <span className="ms-info-icon"><Target size={23} aria-hidden="true" /></span>
      <div><p className="ms-info-kicker">OUR PURPOSE</p><h2 id="about-mission">A clearer path from title to subtitle</h2><p>Finding the right subtitle should feel straightforward. MugiSub brings title details, seasons, episodes, languages, and download options into one catalogue, so you can spend less time searching and more time watching.</p></div>
    </section>
    <section className="ms-about-section" aria-labelledby="about-how">
      <div className="ms-about-section-heading"><p className="ms-info-kicker">HOW IT WORKS</p><h2 id="about-how">Three steps to the story</h2></div>
      <div className="ms-about-steps">{steps.map((step, index) => <article className="ms-info-card" key={step.title}><span className="ms-about-step-number">0{index + 1}</span><step.icon size={25} aria-hidden="true" /><h3>{step.title}</h3><p>{step.text}</p></article>)}</div>
    </section>
    <section className="ms-about-section" aria-labelledby="about-collection">
      <div className="ms-about-section-heading"><p className="ms-info-kicker">THE COLLECTION</p><h2 id="about-collection">A place for every kind of watch</h2></div>
      <div className="ms-info-card ms-about-collection"><Film size={27} aria-hidden="true" /><p>Explore movie subtitles, follow episodes across a TV season, discover drama releases, or browse anime. Each title page shows the subtitle options currently available in the MugiSub catalogue.</p><Link className="ms-info-button" href="/titles">Browse the catalog <ArrowRight size={17} aria-hidden="true" /></Link></div>
    </section>
    <section className="ms-about-section" aria-labelledby="about-values">
      <div className="ms-about-section-heading"><p className="ms-info-kicker">WHAT MATTERS TO US</p><h2 id="about-values">Built around the little details</h2></div>
      <div className="ms-about-principles">{principles.map((item) => <article className="ms-info-card" key={item.title}><item.icon size={23} aria-hidden="true" /><h3>{item.title}</h3><p>{item.text}</p></article>)}</div>
    </section>
    <section className="ms-about-cta" aria-labelledby="about-cta"><div><p className="ms-info-kicker">A LITTLE CLOSER TO THE STORY</p><h2 id="about-cta">Have a question or an idea?</h2><p>We’d like to hear what would make finding subtitles easier for you.</p></div><Link className="ms-info-button" href="/contact">Contact us <ArrowRight size={17} aria-hidden="true" /></Link></section>
  </div>;
}
