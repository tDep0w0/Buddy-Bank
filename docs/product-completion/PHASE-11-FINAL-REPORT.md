# Phase 11 — Báo cáo cuối và điều kiện merge

## IMPLEMENTED

- `FriendsSelector` trước đây chuyển cả `friend.image_url` và `item.image_url` vào `Image.source.uri` ở ô đã chọn và danh sách. Giá trị `default:pig` là ID nội bộ của SVG đóng gói, không phải URL; React Native đưa scheme `default:` tới network loader và báo không có handler. `DebtDetailElement` và một số picker cũng có đường truyền URI chưa phân loại; các hàng chỉ nhận HTTPS thì bỏ qua avatar mặc định thay vì giải mã nó.
- `services/avatarSource.ts` phân loại 12 ID đã đăng ký, URL HTTP(S) và URI ảnh cục bộ chỉ tại picker/preview. `components/appTab/common/Avatar.tsx` render SVG đã đóng gói mà không gọi mạng; URL ảnh thật vẫn đi qua native `Image` với cache hiện có. ID lạ, dữ liệu trống, URL không hỗ trợ hoặc tải ảnh thất bại chuyển sang chữ viết tắt hay fallback của ngữ cảnh. Khi URI đổi, trạng thái lỗi được đặt lại. Không chuyển hoặc sửa ID trong cơ sở dữ liệu.
- Shared Avatar được dùng cho Home, group/balance rows, Create Group, group management, Friends/requests/detail, Profile và picker, payer dropdown, split breakdown và debt cards. Các avatar trang trí của dòng biên lai dùng asset tĩnh; Payment Reports/Activity không tải avatar động. Signed receipt viewers vẫn dùng đúng luồng URL riêng, không qua avatar resolver.
- Create Group dùng một danh sách cuộn, padding chung, keyboard inset và safe area. Danh sách đã chọn nằm ngay dưới ô tìm kiếm, có tên đầy đủ (ví dụ `Test B`), ảnh đúng, trạng thái chọn và thao tác xóa dễ nhận biết; lọc danh sách không xóa lựa chọn. Có Cancel, xác nhận bỏ bản nháp, khóa submit đồng thời và báo khi chưa rõ kết quả tạo nhóm. Vẫn gửi `invitee_ids`: chỉ người tạo vào nhóm ngay.

## TESTED

- Frontend **294 test / 50 tệp**, backend **253 test** với PostgreSQL riêng; không giảm baseline. Thêm test Pig SVG, mọi ID đã đăng ký, URI hợp lệ/không hợp lệ, fallback khi native image lỗi, row đã chọn và tên đầy đủ, lọc/bỏ chọn, cùng payload `invitee_ids`. Backend giữ kiểm thử chỉ owner vào ngay và lời mời không cấp quyền trước khi chấp nhận.
- `npm ci`, lint, typecheck, Expo dependency check, Expo Doctor **18/18** và iOS export pass. Kiểm tra toàn dải PR với Gitleaks và `git diff --check` trước push.
- Rà soát so với `origin/main`: auth/actor-scoped reads, dedup/timeout/cancel, phân tách hồ sơ và điều hướng, quyền với group/receipt, logic tài chính và các điểm render ảnh. Bản sửa cuối không đụng backend, migrations, dependency, auth hay CI. Không phát hiện secret, tệp env thật, ảnh chụp riêng tư hay bản backup được track; chỉ có `.env.example`. Không chạy lại hosted reset/smoke có ghi dữ liệu.

## VERIFIED

Mở route Create Group trong phiên có sẵn trên iPhone 16 Plus ở System Light và Dark; ảnh thật cho thấy header, Cancel, tìm bạn và danh sách. Không thấy red screen trong lần mở đó. Ảnh được giữ riêng ngoài Git. Đây là kiểm tra render, không phải xác nhận thao tác chọn/bỏ chọn `default:pig` hay gửi lời mời thật.

## BLOCKED — chờ xác nhận thao tác

Device Hub không cung cấp cửa sổ tương tác. Chủ repo cần chọn rồi bỏ chọn người bạn thật có `default:pig` ở Light và Dark, xác nhận ảnh và tên đầy đủ ở cả hai vị trí, rồi xác nhận một nhóm test tạo với lời mời đúng như [checklist](VISUAL-QA-CHECKLIST.md). Cho đến khi có xác nhận, PR #6 chưa merge; không có merge SHA hay post-merge validation. `main` local và `origin/main` đều ở `eb4de0dd43ed6a991d6111925171684d992d6015` tại thời điểm rà soát.

Giới hạn đã biết: npm báo 46 advisory (35 moderate, 11 high); P95 dev không đạt dưới 500 ms ổn định; chưa xác nhận iPhone vật lý hoặc AI receipt provider sau lỗi cấu hình trước đó. Tiếng Việt và các tính năng Phase 12 còn lại chưa triển khai. Không reset Supabase, sửa A/B/C hay demo trong checkpoint này.
