# VibeStage — Privacy Policy

- **Version:** MVP Beta Draft (`2026-12-03`)
- **Language:** English (`EN` active; Vietnamese `VI` edition scheduled for `v1.1`)

> **Legal Counsel Review Notice:** Draft for MVP Beta — must be reviewed by qualified legal and tax counsel before enabling paid Pro subscriptions in v1.1.

## 1. Regulatory Baseline & Data Minimization

VibeStage is designed around strict data minimization aligned with Vietnam's Personal Data Protection Law (**Law No. 91/2025/QH15**, effective January 1, 2026) and core GDPR principles.

- We collect only the minimum data needed to operate your workspace: verified OAuth email, display name, preferred locale, saved scene configurations, and StageProfile media you explicitly upload.
- We collect **zero** government identification numbers or documents (no CCCD, CMND, passport, or SSN — `BR-042`).

## 2. Zero Third-Party CDN Tracking

- All web fonts and static assets are self-hosted on Cloudflare edge infrastructure.
- VibeStage does **not** load third-party font CDNs or external OAuth avatar images on user settings or public StageProfile pages, preventing third-party IP leakage (`BR-041`).

## 3. IP Hashing, Cookies & Operational Telemetry

- Raw visitor IP addresses are **never** stored in database tables. Abuse rate-limiting and anti-spam checks use short-lived, cryptographically salted hashes (`SHA-256`).
- **Essential cookies only:**
  - `vs_session` — HttpOnly, Secure, SameSite=Lax authenticated session token.
  - `vs_guest_q` — Signed guest daily export quota token.
  - `vs_mid` — Rotated daily anonymous measurement identifier for aggregate product telemetry (zero cross-site ad tracking).

## 4. Waitlist & Beta Retention

If you voluntarily opt in to a feature waitlist (such as Pro early access), your email is used solely for launch notifications and is automatically purged within **6 months** after the Beta period concludes unless you opt into an active subscription (`BR-051`).

## 5. Your Rights: Export JSON & Permanent Deletion

- **Data Portability (`BR-043`):** Download a complete JSON archive (`vibestage-account-export.json`) containing your account record, scenes, and StageProfile configuration at any time from `/settings`.
- **Permanent Hard Delete (`BR-044`):** Permanently erase your account, D1 database rows, and uploaded R2 media assets within **60 seconds** from `/settings` by typing `DELETE`. Independent public Remix scenes created by other users remain preserved without your personal profile link.

## 6. Privacy & Compliance Contacts

- **Privacy & Data Subject Requests:** `vibestage-privacy@toniboy.io.vn`
- **Abuse & Policy Reports:** `vibestage-abuse@toniboy.io.vn`
- **Copyright & DMCA Notices:** `vibestage-dmca@toniboy.io.vn`
