# VibeStage — Billing, Refund & Grace Period Policy

- **Version:** MVP Beta Draft (`2026-12-03`)
- **Language:** English (`EN` active; Vietnamese `VI` edition scheduled for `v1.1`)

> **Legal Counsel Review Notice:** Draft for MVP Beta — must be reviewed by qualified legal and tax counsel before enabling paid Pro subscriptions in v1.1.

## 1. Current MVP Beta Status (Free — No Charges Collected)

During MVP Beta, VibeStage is **100% free to use** and collects **zero** payment card details or subscription charges. Clicking **"Upgrade to Pro — $9/mo"** in `/settings` only records your early-access interest for v1.1 (`F-28`).

## 2. Planned Pro Plan & Merchant of Record (`v1.1`)

When paid **Pro ($9/month)** subscriptions launch in **v1.1**, checkout, global VAT/sales tax collection, invoicing, and payment processing will be handled by **Polar.sh** acting as our Merchant of Record (MoR). VibeStage will never store raw payment card numbers.

## 3. 14-Day Refund Policy (`BR-055`)

- New Pro subscriptions will be eligible for a **full refund within 14 calendar days** of the initial charge if you are unsatisfied or subscribed by mistake.
- Refunds are processed directly through **Polar.sh** back to your original payment method.

## 4. 7-Day Payment Failure Grace Period (`BR-055`)

- If a recurring renewal charge fails, your account enters a **7-day grace period** (`subscription_past_due`) while Polar.sh retries payment and notifies you to update your billing method.
- During the 7-day grace period, your published StageProfile remains online without abrupt disruption.

## 5. Non-Destructive Downgrade (`archived_by_downgrade`)

If a Pro subscription is cancelled or expires after the 7-day grace period, your account transitions cleanly back to the Free tier. StageProfile blocks exceeding the Free limit (3 blocks) are marked `archived_by_downgrade` instead of being deleted, so you can re-enable them or export your data at any time.

## 6. Billing, Privacy & Legal Contacts

- **Privacy & Account Billing Inquiries:** `vibestage-privacy@toniboy.io.vn`
- **Abuse & Policy Reports:** `vibestage-abuse@toniboy.io.vn`
- **Copyright & DMCA Notices:** `vibestage-dmca@toniboy.io.vn`
