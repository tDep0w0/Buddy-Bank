# Phase 11.6 — Sự cố kết nối và Settings

Checkpoint kế tiếp: [bản sửa avatar cuối Phase 11](PHASE-11-FINAL-REPORT.md).

## VERIFIED — nguyên nhân và phép đo

Tái hiện trên cấu hình thật: Expo trỏ tới `10.0.0.248:8000` khi Mac đang ở `172.31.2.69`. FastAPI lắng nghe `0.0.0.0:8000`. Mac và Simulator không nhận HTTP từ URL cũ trong phép thử 3–4 giây (cả health và GET có bearer); không thể quy độ trễ đó cho handler/database. Cùng Simulator nhận `/health` 200 qua loopback (~2.6 ms) và IP hiện tại (~32 ms); Mac loopback ~0.9 ms. Khi mạng của Mac quay về IP cũ, health trên IP đó lại trả 200. Profile và Groups đọc trực tiếp qua Supabase Auth/PostgREST; Home, Friends và luồng tiền gọi FastAPI nên chỉ các tuyến sau bị kẹt.

GET trước sửa không truyền `timeoutMs`; log `network` nghĩa là fetch lỗi mà không có abort của ứng dụng. Không có retry hay refresh-on-401 trong wrapper cũ. Mốc rất đều ~75.02 s phù hợp với giới hạn thiết lập TCP Darwin (`net.inet.tcp.keepinit=75000` ms), không phải bộ đếm JavaScript. Không có trace TCP của lần chủ repo gặp lỗi để khẳng định chính xác bộ đếm native nào đã kích hoạt. Đã kiểm tra FastAPI xác thực Supabase chạy trong thread pool, session async theo request commit/rollback/close, pool 10+5; không quan sát được HTTP, auth, pool hay SQL trong nhánh lỗi địa chỉ. Không sửa backend hoặc nâng timeout.

Đăng nhập A/B/C qua Supabase: 157–337 ms trong các lần thử. Sáu đường dẫn authenticated: summary, financial-summary, activity limit 8, hai hướng payment reports và friend badge. Số dưới đây là các lần probe HTTP, không phải thời gian React Native:

| Điểm đo | HTTP 200 | p50 / p95 / max (ms) |
|---|---:|---:|
| Mac, tuần tự | 54/54 | 231 / 409 / 1194 |
| Mac, lô 18 song song | 54/54 | 496 / 634 / 878 |
| Simulator qua curl, tuần tự | 33/36 | 445 / 2846 / 2970 |
| Simulator qua curl, lô 18 song song | 36/36 | 397 / 583 / 604 |

Ba probe Simulator tuần tự chưa phân loại được; percentile chỉ tính mẫu HTTP 200. Mục tiêu p95 <500 ms đạt ở Mac tuần tự, không đạt ở các tải còn lại. Không dùng số này để suy ra đạt mục tiêu sau đăng nhập.

**Ứng dụng thật, iPhone 16 Plus / Expo Go:** cấu hình cũ hiển thị lỗi trên Home; sau khi chuyển sang loopback và khởi động lại Metro, phiên có sẵn hiển thị số dư và hoạt động. Một vòng mở route bằng deep link ấm, đo tới ảnh OCR đầu tiên có dấu hiệu sẵn sàng: Home 0.65 s, Groups 0.66 s, Friends (có Details) 0.77 s, Profile 0.65 s, Settings 0.65 s và Appearance 0.65 s. Đây là cận trên trong một mẫu có cả ảnh/OCR, có thể đang dùng dữ liệu đã tải; không phải cold login hoặc walkthrough bằng tay. Ảnh giữ riêng ngoài Git.

## IMPLEMENTED — trước và sau

| Màn hình | Request, trigger và thay đổi |
|---|---|
| Startup | `getSession` khi mount để redirect; hai listener có trách nhiệm khác nhau: draft actor và root redirect. Root hiện hủy FastAPI reads khi logout/đổi actor. Không prefetch các tab. |
| Login | Supabase password/OAuth; kiểm tra/tạo profile cũ nếu thiếu; chuyển Home. Không thay chính sách auth. |
| Home | Focus/pull từng bắt đầu bốn GET trong một `Promise.all`; lỗi một nhánh chặn tất cả. Nay summary, activity, và cặp payment reports cập nhật độc lập, có retry theo phần. Context picker chỉ gọi group list và friend summaries khi bấm Add expense. |
| Groups | Focus/search debounce 300 ms/pull → PostgREST `user_group` join group; trạng thái theo actor, guard latest; filter tại chỗ, refocus tải lại để thấy archive/restore. |
| Friends | Focus/pull → `/friends/financial-summary`; header badge riêng; giữ danh sách cũ và bỏ response stale bằng latest guard. |
| Profile | Auth `getUser` + PostgREST `user`; trước chỉ mount và còn gọi `getUser` thêm ở ngoài; nay actor key, focus refresh dùng một helper, có retry và giữ dữ liệu cũ. Legacy bootstrap chỉ khi thiếu. |
| Spending | Khi mở đọc group list PostgREST; chọn nhóm mới paginate search và lấy expense details; guard latest theo chọn nhóm, chỉ tổng hợp khi đủ lịch sử. |
| Group Detail | Focus: group/header/member totals, balances và members; Expenses search theo filter/page, debounce/cancel. Trước luôn tải debts và hai hướng reports; nay chỉ khi mở Debts. Menu mới chỉ đọc quyền khi mở. |
| Friend Detail | Focus/pull: detail, activity và hai hướng reports; guard actor/latest. Nếu một hướng report lỗi, không hiển thị tổng pending từ dữ liệu thiếu. |
| Payment Reports | Focus/pull: hai hướng reports, summary, activity và history theo group; trước đổi hướng tái gọi vì `direction` nằm trong dependency, nay chọn từ bộ dữ liệu đã tải. |

Shared FastAPI GET đang chạy được ghép theo actor, đường dẫn đầy đủ và timeout; không cache kết quả đã kết thúc, không chia sẻ khi có signal/header tùy chỉnh. Trạng thái màn hình giữ dữ liệu render theo actor. Deadline mặc định 8 s đọc, 15 s ghi (payment có 20 s riêng), tính cả lấy session và parse; phân biệt lỗi mạng, timeout, hủy, auth/quyền và backend. Retry thủ công; không tự replay báo cáo thanh toán, giữ idempotency intent khi chưa rõ kết quả. Kết quả benchmark không phải đếm request theo từng thao tác app; hai endpoint lặp đã tìm thấy call sites chồng nhau, không thấy vòng lặp focus hoặc retry storm trong code. Direct-Supabase reads và một số legacy handler vẫn không đi qua wrapper.

- PasswordInput dùng icon trong trường, target 44 pt, mặc định ẩn, giữ input instance, cố gắng khôi phục vùng chọn iOS; login/signup/reset/change giữ đúng autofill hint.
- Profile tách field cá nhân và Edit khỏi Settings. Settings có Appearance, Change password, About/version và logout cục bộ; Appearance có preview System/Light/Dark và dùng cùng storage/theme provider. Chưa triển khai bản dịch Vietnamese, lưu ngôn ngữ hoặc selector. Dùng English cho tới khi có danh mục hoàn chỉnh, gồm thuật ngữ khoản phải thu/phải trả, báo thanh toán/tất toán, hoàn tiền, ngày mua/ngày ghi nhận; không đổi định dạng tiền/ngày chỉ để dịch.
- Group Detail ellipsis sử dụng quyền đọc từ backend; khi archive/restore/leave có xác nhận. Kiểm tra các ràng buộc hiện có vẫn ở backend, nội dung lỗi 4xx được giữ. Đã tạo **một nhóm QA riêng**, A là owner và có số dư 0; archive → restore → archive đều HTTP 204; đọc management được khi archive và `archived_at` đúng trên PostgREST. Giữ nhóm QA ở Archived vì không có luồng xóa; không đụng các nhóm demo.

## TESTED và BLOCKED

- Local: `npm ci`, lint, typecheck, frontend tests, Expo dependency check, Doctor 18/18, iOS export; backend 253 test trên DB tạm. Không có thay đổi dependency; npm vẫn báo 46 advisory. Hồi quy bổ sung cho timeout, coalescing, actor/cancellation, không retry ghi và archive/restore contract. Theme storage vẫn có test baseline.
- Chưa xác minh trên UI: đăng nhập mới A/B/C và mục tiêu 1–2 s từ lúc submit, tap qua bốn tab, đổi theme và restart, hành vi con trỏ/autofill, menu archive/restore, thiết bị vật lý. Device Hub không có cửa sổ tương tác. Thực hiện [checklist](VISUAL-QA-CHECKLIST.md) để đóng các mục này. Không bắt đầu Phase 12 hoặc merge.
