'use client';

import Link from 'next/link';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Bug, Clock3, Headphones, Heart, HelpCircle, LifeBuoy, Mail, MapPin, MessageCircle, Search, Send, UserRound } from 'lucide-react';

const contactEmail = 'hello@mugisub.example';
const categories = ['General Inquiry', 'Technical Support', 'Feature Request', 'Bug Report'] as const;

function openEmailDraft(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const subject = `[MugiSub: ${data.get('category')}] ${data.get('subject')}`;
  const body = `Name: ${data.get('name')}\nEmail: ${data.get('email')}\nCategory: ${data.get('category')}\n\n${data.get('message')}`;
  window.location.href = `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function ContactPage() {
  return <div className="ms-info-page ms-contact-page">
    <Link className="ms-info-back" href="/"><ArrowLeft size={17} aria-hidden="true" /> Back to home</Link>
    <header className="ms-info-intro">
      <span className="ms-info-kicker">WE’RE HERE TO LISTEN</span>
      <h1><MessageCircle size={38} aria-hidden="true" /> Contact <em>MugiSub</em></h1>
      <p>Found a subtitle issue? Have a question or an idea for the catalogue? Tell us what’s on your mind. For a subtitle issue, include the title, episode, language, and file format.</p>
    </header>
    <div className="ms-contact-layout">
      <section className="ms-info-card ms-contact-form-card" aria-labelledby="contact-form-title">
        <div className="ms-contact-card-heading"><span className="ms-info-icon"><Mail size={22} aria-hidden="true" /></span><div><h2 id="contact-form-title">Send us a message</h2><p>Fill in the details below to prepare an email in your mail app.</p></div></div>
        <form onSubmit={openEmailDraft} className="ms-contact-form">
          <div className="ms-contact-two-col">
            <label><span><UserRound size={16} aria-hidden="true" /> Full name</span><input name="name" type="text" autoComplete="name" maxLength={100} placeholder="Your name" required /></label>
            <label><span><Mail size={16} aria-hidden="true" /> Email address</span><input name="email" type="email" autoComplete="email" maxLength={254} placeholder="you@example.com" required /></label>
          </div>
          <label><span>Category</span><select name="category" defaultValue="" required><option value="" disabled>Select a category</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
          <label><span>Subject</span><input name="subject" type="text" maxLength={160} placeholder="A short description of your inquiry" required /></label>
          <label><span><MessageCircle size={16} aria-hidden="true" /> Message</span><textarea name="message" rows={7} maxLength={5000} placeholder="Tell us the details…" required /></label>
          <button className="ms-info-button ms-contact-submit" type="submit"><Send size={17} aria-hidden="true" /> Open email draft</button>
        </form>
        <p className="ms-contact-demo-note">The address and response details shown here are placeholders. The button opens your email app; it does not send a message from this website.</p>
      </section>
      <aside className="ms-contact-side">
        <section className="ms-info-card" aria-labelledby="quick-contact"><div className="ms-contact-card-heading"><span className="ms-info-icon"><Headphones size={22} aria-hidden="true" /></span><div><h2 id="quick-contact">Quick contact</h2><p>Sample details until MugiSub support channels are finalised.</p></div></div>
          <div className="ms-contact-detail"><Mail size={20} aria-hidden="true" /><div><strong>Email support</strong><a href={`mailto:${contactEmail}`}>{contactEmail}</a><small>Placeholder address</small></div></div>
          <div className="ms-contact-detail"><Clock3 size={20} aria-hidden="true" /><div><strong>Response time</strong><span>1–2 business days</span><small>Sample estimate</small></div></div>
          <div className="ms-contact-detail"><MapPin size={20} aria-hidden="true" /><div><strong>Support hours</strong><span>Monday–Friday, 9 AM–6 PM UTC</span><small>Sample hours</small></div></div>
        </section>
        <section className="ms-info-card" aria-labelledby="contact-help"><div className="ms-contact-card-heading"><span className="ms-info-icon"><HelpCircle size={22} aria-hidden="true" /></span><div><h2 id="contact-help">Before you write</h2><p>A few details help identify your subtitle.</p></div></div>
          <div className="ms-contact-tip"><Search size={20} aria-hidden="true" /><p><strong>Looking for a title?</strong> Check the catalogue by name or category.</p></div>
          <div className="ms-contact-tip"><Bug size={20} aria-hidden="true" /><p><strong>Found a file problem?</strong> Include the title, episode, language, format, and what went wrong.</p></div>
          <div className="ms-contact-tip"><Heart size={20} aria-hidden="true" /><p><strong>Have an idea?</strong> Choose Feature Request and tell us what would help.</p></div>
          <Link className="ms-contact-resource" href="/titles">Browse the catalog <ArrowRight size={16} aria-hidden="true" /></Link>
        </section>
        <section className="ms-info-card ms-contact-resource-card" aria-labelledby="more-resources"><div className="ms-contact-card-heading"><span className="ms-info-icon"><LifeBuoy size={22} aria-hidden="true" /></span><div><h2 id="more-resources">Explore MugiSub</h2><p>Helpful places to start.</p></div></div><Link href="/about">About MugiSub <ArrowRight size={16} aria-hidden="true" /></Link><Link href="/titles">Subtitle catalog <ArrowRight size={16} aria-hidden="true" /></Link></section>
      </aside>
    </div>
  </div>;
}
