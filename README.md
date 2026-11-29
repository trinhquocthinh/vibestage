# VibeStage

Xưởng dựng cảnh tương tác 2D/3D tham số hóa (_Preset-Driven Visual Scene Studio_) dành cho Freelancer, Designer/Developer & Vibecoder.

## Trạng thái hiện tại

- **Epic 0 — Đã nghiệm thu trên SIT (`https://vibestage-sit.toniboy.io.vn`):** Yarn 4 Monorepo Clean Architecture, cổng `yarn verify` (`>= 80%` coverage), 20 bảng Cloudflare D1 + R2 buckets (`sit` & `prod`) và CI/CD GitHub Actions.
- **Epic G0 — Đang chạy đo lường (`https://vibestage.toniboy.io.vn`):** nhánh `prod` giữ ở bản tĩnh + Waitlist tại commit `966e7a6` để đo Cổng G0.
- **Tiếp theo:** **Epic 1 — Walking Skeleton (`E1-S1-T1`)**.

## Cấu trúc Monorepo

- `apps/web` — React 19 + Vite SPA (`@cloudflare/vite-plugin`), self-hosted Variable Fonts (`.woff2`), CSS tokens theo WCAG.
- `apps/api` — Hono + `@hono/zod-openapi` Cloudflare Worker, Drizzle ORM (20 bảng D1), R2 bucket binding.
- `packages/contracts` — Zod schemas, `as const` enums, OpenAPI spec & kiểu `openapi-fetch` sinh tự động.
- `packages/scene-engine` — Lõi đồ họa `Three.js` + Canvas 2D thuần (không phụ thuộc React/Hono).
- `prototypes/` — 3 nguyên mẫu tĩnh & Waitlist Worker của Epic G0.

## Bắt đầu nhanh

```bash
# Cài phụ thuộc
yarn install

# Tạo file env cục bộ cho Worker
cp .env.example apps/api/.dev.vars

# Áp migration & chạy đồng thời Web + Worker + Miniflare D1/R2
yarn workspace @vibestage/api db:migrate:local
yarn workspace @vibestage/api db:seed:local
yarn dev

# Chạy toàn bộ cổng kiểm định chất lượng
yarn verify
```
