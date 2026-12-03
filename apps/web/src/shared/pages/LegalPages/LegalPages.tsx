import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { findLegalDocument, LEGAL_DOCUMENTS } from './legalCatalog.js';
import './LegalPages.css';
import {
  LEGAL_CONTACTS,
  LEGAL_COUNSEL_NOTICE,
  LEGAL_DRAFT_DATE,
  LEGAL_LOCALE_NOTE,
  type LegalDocument,
} from './legalTypes.js';

interface LegalPagesProps {
  readonly slug: string | null;
}

const TOP_NAV = [
  ['/', 'Gallery'],
  ['/studio', 'Studio'],
  ['/settings', 'Settings'],
  ['/legal', 'Legal'],
] as const;

function LegalTopbar() {
  return (
    <header className="vs-legal-topbar">
      <div className="vs-legal-topbar__in">
        <a className="vs-legal-brand" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
          <span className="vs-legal-brand__mark" aria-hidden="true" />
          <span>VibeStage</span>
        </a>
        <nav className="vs-legal-topnav" aria-label="Primary navigation">
          {TOP_NAV.map(([href, label]) => (
            <a
              key={href}
              href={href}
              aria-current={href === '/legal' ? 'page' : undefined}
              className={`vs-legal-topnav__link${href === '/legal' ? ' vs-legal-topnav__link--on' : ''}`}
              onClick={(e) => handleSpaLinkClick(e, href)}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}

function LegalTabsNav({ activeSlug }: { readonly activeSlug: string | null }) {
  return (
    <nav className="vs-legal-tabs" aria-label="Legal documents">
      <a
        href="/legal"
        aria-current={activeSlug === null ? 'page' : undefined}
        className={`vs-legal-tab${activeSlug === null ? ' vs-legal-tab--on' : ''}`}
        onClick={(e) => handleSpaLinkClick(e, '/legal')}
      >
        Overview
      </a>
      {LEGAL_DOCUMENTS.map((doc) => {
        const href = `/legal/${doc.slug}`;
        const active = activeSlug === doc.slug;
        return (
          <a
            key={doc.slug}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`vs-legal-tab${active ? ' vs-legal-tab--on' : ''}`}
            onClick={(e) => handleSpaLinkClick(e, href)}
          >
            {doc.shortLabel}
          </a>
        );
      })}
    </nav>
  );
}

function LegalContactCard() {
  return (
    <section className="vs-legal-card" aria-labelledby="legal-contacts-title" data-testid="legal-contact-box">
      <h2 id="legal-contacts-title" className="vs-legal-card__title">
        Dedicated Legal &amp; Compliance Contacts
      </h2>
      <p className="vs-legal-muted">
        All three addresses route directly to the VibeStage operations inbox via Cloudflare Email Routing.
      </p>
      <div className="vs-legal-contacts">
        {LEGAL_CONTACTS.map((c) => (
          <div key={c.id} className="vs-legal-contact">
            <span className="vs-legal-contact__lbl">{c.label}</span>
            <a className="vs-legal-contact__mail" href={`mailto:${c.email}`}>
              {c.email}
            </a>
            <span className="vs-legal-muted">{c.purpose}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function LegalHubView() {
  return (
    <section className="vs-legal-hub" data-testid="legal-hub-grid" aria-label="Legal documents overview">
      {LEGAL_DOCUMENTS.map((doc) => (
        <a
          key={doc.slug}
          href={`/legal/${doc.slug}`}
          className="vs-legal-hub-card"
          onClick={(e) => handleSpaLinkClick(e, `/legal/${doc.slug}`)}
        >
          <span className="vs-legal-mono">{doc.ruleRefs}</span>
          <h2 className="vs-legal-card__title">{doc.title}</h2>
          <p className="vs-legal-muted">{doc.summary}</p>
          <span className="vs-legal-hub-card__cta">Read policy →</span>
        </a>
      ))}
    </section>
  );
}

function LegalDocumentArticle({ doc }: { readonly doc: LegalDocument }) {
  return (
    <article className="vs-legal-card vs-legal-article" data-testid="legal-doc-article">
      <header className="vs-legal-article__head">
        <span className="vs-legal-mono">
          {doc.ruleRefs} · {doc.sourceMarkdown}
        </span>
        <h2 className="vs-legal-article__title">{doc.title}</h2>
        <p className="vs-legal-muted">{doc.summary}</p>
      </header>
      {doc.sections.map((section) => (
        <section key={section.heading} className="vs-legal-section">
          <h3 className="vs-legal-section__title">{section.heading}</h3>
          {section.paragraphs.map((text) => (
            <p key={text} className="vs-legal-body">
              {text}
            </p>
          ))}
          {section.bullets ? (
            <ul className="vs-legal-list">
              {section.bullets.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </article>
  );
}

function LegalNotFoundView({ slug }: { readonly slug: string }) {
  return (
    <section className="vs-legal-card" role="status" data-testid="legal-not-found">
      <h2 className="vs-legal-card__title">Legal document not found</h2>
      <p className="vs-legal-muted">
        No policy exists at <code className="vs-legal-mono">/legal/{slug}</code>. Browse the available
        documents in the Legal Hub or return to Gallery.
      </p>
      <div className="vs-legal-actions">
        <a
          href="/legal"
          className="vs-legal-btn vs-legal-btn--accent"
          onClick={(e) => handleSpaLinkClick(e, '/legal')}
        >
          Back to Legal Hub
        </a>
        <a href="/" className="vs-legal-btn" onClick={(e) => handleSpaLinkClick(e, '/')}>
          Return to Gallery
        </a>
      </div>
    </section>
  );
}

// Trang pháp lý & tin cậy (/legal, /legal/:slug, /terms, /privacy) — Dark Obsidian Studio, 0-Zod, 0 CDN ngoài (E5-S2-T3).
export function LegalPages({ slug }: LegalPagesProps) {
  const activeDoc = findLegalDocument(slug);
  const isNotFound = slug !== null && activeDoc === null;

  return (
    <div className="vs-legal-page" data-theme="dark" data-testid="legal-page">
      <LegalTopbar />
      <main className="vs-legal-main">
        <header className="vs-legal-hero">
          <p className="vs-legal-mono">
            MVP BETA DRAFT · EFFECTIVE {LEGAL_DRAFT_DATE} · {LEGAL_LOCALE_NOTE}
          </p>
          <h1 className="vs-legal-title">Legal &amp; Trust Center</h1>
        </header>
        <aside className="vs-legal-notice" role="note" data-testid="legal-counsel-notice">
          <strong>Legal Counsel Review Notice:</strong> {LEGAL_COUNSEL_NOTICE}
        </aside>
        <LegalTabsNav activeSlug={activeDoc ? activeDoc.slug : slug === null ? null : '__missing__'} />
        {isNotFound ? (
          <LegalNotFoundView slug={slug} />
        ) : activeDoc ? (
          <LegalDocumentArticle doc={activeDoc} />
        ) : (
          <LegalHubView />
        )}
        <LegalContactCard />
      </main>
    </div>
  );
}
