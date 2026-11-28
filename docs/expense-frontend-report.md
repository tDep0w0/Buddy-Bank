# Báo cáo hoàn tất frontend expense — Phase 4

**Branch:** `feat/expense-frontend`  
**Base:** `ddd3da9`  
**Trạng thái:** Hoàn tất triển khai frontend, chưa merge/deploy.

## Tính năng đã triển khai

- Đã thêm DTO FastAPI riêng cho request/response expense; không dùng Supabase row types làm API contract.
- API client dùng `getAuthHeaders`, gắn Bearer token cho expense GET/POST/PUT/DELETE; xử lý 401, 403, 404, 409, 422, lỗi 503 và DELETE 204 rỗng. Request không có `created_by`.
- Tiền trong luồng expense và tổng group được xử lý bằng integer cents. Chia đều sắp xếp theo ID để phân bổ remainder tất định; custom split kiểm tra số tiền dương, participant duy nhất và tổng khớp.
- Màn thêm expense lấy `groupId`, danh sách thành viên và identity thực từ Supabase; hỗ trợ chọn payer, chia đều/custom, category, loading/error/validation, chặn submit lặp và gửi qua FastAPI. Không gửi ngày expense vì API hiện không hỗ trợ.
- Luồng receipt dùng auth khi gọi AI, có thêm/sửa/xóa item, gán thành viên cho item và tạo canonical top-level splits bằng tổng allocation item. Item không có người nhận hoặc tổng lệch sẽ bị chặn. Nếu upload/AI lỗi, người dùng có thể tiếp tục bằng dữ liệu receipt mẫu.
- Màn chi tiết lấy expense qua FastAPI, hiển thị payer/category/tổng/splits/items; chỉ creator có `created_by` mới thấy xóa. Expense legacy không owner chỉ đọc. Xóa có xác nhận và group được tải lại khi quay về.
- Tắt thao tác xóa group trực tiếp và giải thích rằng group có thể chứa lịch sử tài chính.
- Sửa lỗi TypeScript `AvatarValue` tại `GroupPhotoPicker` và thêm lệnh `npm run typecheck`.

## Các tệp thay đổi

- API/tiền: `frontend/src/services/expense.ts`, `frontend/src/services/money.ts`, `frontend/src/types/expenseApi.ts`, `frontend/src/services/group.ts`.
- Màn thêm và receipt review: `frontend/src/app/otherTab/addExpense.tsx`, `frontend/src/app/otherTab/review-item/`, `frontend/src/services/receipt.ts`, `frontend/src/services/reviewStore.ts`.
- Màn chi tiết/xóa: `frontend/src/app/otherTab/expense-detail/`, `frontend/src/components/appTab/expense-detail/`.
- Giao diện chia tiền và group: `frontend/src/components/appTab/addExpense/`, `frontend/src/components/appTab/reviewItems/`, `frontend/src/components/appTab/ExpensesContent.tsx`, `ExpensesRow.tsx`, `HeaderExpenses.tsx`, `AddExpenses.tsx`, `GroupPhotoPicker.tsx`, `frontend/src/app/otherTab/groupDetail.tsx`.
- Kiểm thử/cấu hình: `frontend/src/services/money.test.ts`, `frontend/src/services/expense.test.ts`, `frontend/package.json`, `frontend/package-lock.json`.

## Tương thích API

Request gửi amount/price/split dưới dạng chuỗi decimal hai chữ số, ví dụ `"12.34"`. Top-level splits là nguồn accounting duy nhất; item splits aggregate đúng theo user trước khi gửi. Payer độc lập với người tạo và không cần có trong splits. Category `food` trên UI được ánh xạ sang enum backend `fd`. Không gửi field không có trong contract, không gửi `created_by`. Response Decimal được xử lý như chuỗi; DELETE 204 không parse JSON.

## Kiểm tra

- `npm run typecheck`: đạt.
- `npm test`: đạt, **20 tests** trong 2 file.
- `npm run lint`: **0 lỗi**, 9 warning nằm ở file không đổi trong milestone này (`groupTab/_layout`, profile, `InfoCard`, `common/Avatar`).
- `git diff --check`: đạt.
- Test dùng mock fetch; không gọi Supabase, PostgreSQL hoặc OpenRouter và không tạo financial write.
- `npm install` báo tổng cộng 43 dependency advisories, trong đó 2 critical. Chưa chạy audit chi tiết hoặc thay dependency ngoài Vitest; cần phân loại trong dependency-security pass trước release.

## Storage và database còn phụ thuộc

- Không tìm thấy Storage policy trong repository để xác minh quyền bucket `receipts`. Frontend không bật public access: upload dùng session Supabase và tạo signed URL có hạn 1 giờ. Bucket cần policy riêng cho authenticated upload/select. Nếu policy chưa có, scan sẽ báo lỗi và UI có lựa chọn sample receipt.
- Expense hiện lưu signed URL 1 giờ vào `receipt_image_url`; ảnh gốc vì vậy có thể hết hạn khi xem lại. Cần thiết kế backend/storage path có authorization để lấy signed URL mới, hoặc quyết định chính sách lưu trữ khác trước khi kỳ vọng receipt link tồn tại lâu dài.
- Các migration Numeric/ownership/RLS đang do agent khác xử lý. Không thực hiện financial write trong môi trường live. Chỉ bật release sau khi migration/SQL security được phê duyệt và áp dụng theo đúng trình tự.

## Checklist E2E thủ công

1. Đăng nhập, mở group có nhiều thành viên, tạo expense chia đều với số cent không chia hết; xác nhận thứ tự participant ổn định và tổng bằng đúng amount.
2. Tạo custom split có tổng đúng; thử thiếu participant, amount sai định dạng, amount vượt giới hạn và tổng lệch.
3. Chọn payer khác actor; xác nhận payer vẫn là thành viên group và không bị ép thành participant.
4. Dùng receipt bucket private đã cấu hình policy; scan, sửa item, thêm/bỏ item, thay participant, xác nhận item total và aggregate splits khớp, rồi submit.
5. Gỡ policy ở môi trường test hoặc giả lập upload/AI lỗi; xác nhận thông báo và sample flow không làm public receipt.
6. Mở detail bằng creator, member khác và expense legacy (`created_by = null`); chỉ creator có owner ID mới thấy nút delete.
7. Hủy xác nhận delete, sau đó xác nhận delete; kiểm tra group detail tải lại balance/expense totals.
8. Kiểm tra API 401/403/404/409/422 và response DELETE 204 trong app, không có retry tự động cho lỗi authorization/validation.
9. Xác nhận menu xóa group vẫn bị chặn cho đến khi có luồng archive an toàn.

## Commit hashes

- `963b880` — `feat(expenses): add typed API client and cent helpers`
- `4621977` — `feat(expenses): wire manual and receipt review flows`
- `1791089` — `feat(expenses): show API details and owner deletion`
- `90db2c2` — `fix(expenses): use group membership user relation`

Báo cáo được commit riêng sau các commit implementation trên.
