# VibeStage — Quy tắc Bắt buộc cho AI Coding Agent

> Tài liệu dự án (Single Source of Truth) nằm tại `/Volumes/MVP Project/Persional/Product-docs/VibeStage/` (không tạo thư mục `docs/` rời trong repo mã nguồn này).

1. Đọc `04-sdd.md` (SPEC tương ứng) và `02-business-rules.md` (BR liên quan) TRƯỚC KHI viết code. Nếu yêu cầu chưa có SPEC, dừng lại hỏi thay vì tự đoán.
2. Tuyệt đối tuân thủ Clean Architecture 4 tầng (`domain` -> `application` -> `infrastructure` / `presentation`) cho cả `apps/web` và `apps/api`. Không đặt business logic trong React component hay Hono route handler; không tạo file kiểu `xxxService.ts`.
3. Một component / một use case / một hàm tiện ích / một union `as const` mỗi file; file <= 250 dòng và hàm <= 60 dòng; mọi định danh code viết bằng Tiếng Anh, mô tả test (`it`) và comment viết bằng Tiếng Việt.
4. Mỗi hàm thuần mới ở `domain/` và use case ở `application/` BẮT BUỘC đi kèm unit test (`>= 80%` coverage); luồng chạm D1/R2 phải có `.itest.ts` trên Miniflare.
5. Không sửa bất kỳ quy tắc nào trong `domain/` nếu chưa đối chiếu và cập nhật `02-business-rules.md`; giữ nguyên `actorId` và `subscriptionPlan` trích từ phiên máy chủ, không tin payload từ client.
6. Luôn chạy `yarn verify` xanh 100% trước khi báo hoàn tất một subtask (từ Epic 0 trở đi).
