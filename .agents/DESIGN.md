---
name: DatSanVN
colors:
  primary: "#0F172A"
  secondary: "#475569"
  background: "#F1F5F9"
  surface: "#FFFFFF"
  surface-subtle: "#F8FAFC"
  surface-muted: "#E2E8F0"
  surface-muted-hover: "#CBD5E1"
  outline: "#64748B"
  on-brand: "#FFFFFF"
  booking: "#047857"
  booking-hover: "#065F46"
  booking-soft: "#ECFDF5"
  shop: "#C2410C"
  shop-hover: "#9A3412"
  shop-soft: "#FFF7ED"
  error: "#B91C1C"
  error-hover: "#991B1B"
  error-soft: "#FEF2F2"
typography:
  h1:
    fontFamily: Be Vietnam Pro
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: -0.02em
  h2:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  body-bold:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 700
    lineHeight: 1.6
  label:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: 700
    lineHeight: 1.5
  micro:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  md: 8px
  lg: 12px
spacing:
  sm: 8px
  md: 16px
  lg: 24px
components:
  navbar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.body-bold}"
    height: 64px
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.lg}"
    padding: 24px
  card-hover:
    backgroundColor: "{colors.surface-subtle}"
  micro-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.secondary}"
    typography: "{typography.micro}"
  button-booking:
    backgroundColor: "{colors.booking}"
    textColor: "{colors.on-brand}"
    typography: "{typography.body-bold}"
    rounded: "{rounded.md}"
    height: 44px
    padding: 16px
  button-booking-hover:
    backgroundColor: "{colors.booking-hover}"
    textColor: "{colors.on-brand}"
  button-shop:
    backgroundColor: "{colors.shop}"
    textColor: "{colors.on-brand}"
    typography: "{typography.body-bold}"
    rounded: "{rounded.md}"
    height: 44px
    padding: 16px
  button-shop-hover:
    backgroundColor: "{colors.shop-hover}"
    textColor: "{colors.on-brand}"
  button-secondary:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.primary}"
    typography: "{typography.body-bold}"
    rounded: "{rounded.md}"
    height: 44px
    padding: 16px
  button-secondary-hover:
    backgroundColor: "{colors.surface-muted-hover}"
    textColor: "{colors.primary}"
  button-danger:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-brand}"
    typography: "{typography.body-bold}"
    rounded: "{rounded.md}"
    height: 44px
    padding: 16px
  button-danger-hover:
    backgroundColor: "{colors.error-hover}"
    textColor: "{colors.on-brand}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: 44px
    padding: 12px
  slot-available:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.body-bold}"
    rounded: "{rounded.md}"
    height: 44px
  slot-available-hover:
    backgroundColor: "{colors.booking-soft}"
    textColor: "{colors.primary}"
  slot-selected:
    backgroundColor: "{colors.booking}"
    textColor: "{colors.on-brand}"
    typography: "{typography.body-bold}"
    rounded: "{rounded.md}"
    height: 44px
  slot-busy:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.secondary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: 44px
  badge-success:
    backgroundColor: "{colors.booking-soft}"
    textColor: "{colors.booking}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 8px
  badge-neutral:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 8px
  badge-error:
    backgroundColor: "{colors.error-soft}"
    textColor: "{colors.error}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 8px
  highlight-shop:
    backgroundColor: "{colors.shop-soft}"
    textColor: "{colors.shop}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 8px
  table-header:
    backgroundColor: "{colors.background}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
  table-row-alt:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.primary}"
    typography: "{typography.micro}"
  banner-valid:
    backgroundColor: "{colors.booking}"
    textColor: "{colors.on-brand}"
    typography: "{typography.h2}"
    rounded: "{rounded.lg}"
    height: 64px
  banner-rejected:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-brand}"
    typography: "{typography.h2}"
    rounded: "{rounded.lg}"
    height: 64px
  placeholder:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.secondary}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
---

## Overview

**Modern Athletic Clean** chỉ áp dụng Light mode, giao diện tĩnh (phản hồi tức thì, không chuyển động), phân lớp bằng khoảng cách và độ chênh mảng nền. Khu vực công khai (public) điều hướng qua thanh ngang trên cùng (`navbar`); các khu vực quản trị `(user)`, `(partner)`, `(admin)` dùng thêm thanh bên (`RoleSidebar`) đặt trên nền `surface` theo đúng bảng màu token.

Hai nhánh màu thương hiệu tách biệt hoàn toàn về thị giác:

- **Booking (`booking`):** Đặt chỗ, xác nhận, trạng thái thành công.
- **Shop (`shop`):** Mua sắm, sản phẩm, điểm nhấn thương mại.

## Colors

- **Nguồn duy nhất:** Mọi màu sắc chỉ lấy từ bảng token ở trên, dùng màu phẳng (solid).
- **Phân lớp:** Trang dùng `background`; khối nội dung (`card`, bảng, `navbar`, modal) dùng `surface`.
- **Văn bản:** `primary` cho nội dung chính; `secondary` cho chú thích và metadata; `on-brand` chỉ đặt trên `booking`, `shop`, `error` (đạt tương phản WCAG AA).
- **Trạng thái:** Luôn kết hợp nhãn chữ mô tả + biểu tượng + màu badge tương ứng:
  - Thành công / Hợp lệ: `badge-success`
  - Chờ xử lý / Trung tính / Đã hủy / Cảnh báo nhẹ: `badge-neutral`
  - Lỗi / Từ chối / Nghiêm trọng: `badge-error`
- **Biểu đồ:** Tối đa 3 chuỗi dữ liệu theo thứ tự `booking`, `shop`, `secondary` (phân biệt thêm bằng kiểu nét và nhãn trực tiếp). Biểu đồ nhiều hơn 3 nhóm dùng thanh ngang đơn sắc `secondary`, sắp xếp giảm dần kèm số liệu.

## Typography

- Chỉ dùng font, cỡ chữ và độ dày đã khai báo trong `typography`.
- `h1` thu gọn về cỡ `h2` (`20px`) trên màn hình nhỏ.
- Ô nhập liệu giữ tối thiểu cỡ `body` (`16px`) để tránh tự phóng to trên thiết bị di động.
- Số liệu (giá, mã, giờ, số lượng) dùng `body-bold` kèm căn thẳng hàng chữ số (`tabular-nums`).
- Văn bản đọc dài giới hạn độ rộng tối đa tương đương `max-w-3xl`.
- **Ngoại lệ hiển thị kỹ thuật:** Dùng font `JetBrains Mono` (kèm `tabular-nums`) cho mã giao dịch (`bookingCode`, `orderCode`, `inviteCode`), số tiền VND và đồng hồ đếm ngược giữ chỗ 10 phút.

## Layout & Spacing

- Khoảng cách bám sát 3 mức token `spacing` (`8px`, `16px`, `24px`).
- Thanh `navbar` cố định ở mép trên khi cuộn.
- Vùng chạm (touch target) của mọi phần tử tương tác tối thiểu `44px` (`48px` cho nút hành động chính trên di động).

## Elevation & Depth

- Mọi khối mặc định phẳng (không viền, không bóng).
- **Hover:** Thẻ có thể bấm chỉ đổi nền sang `card-hover`.
- **Đổ bóng:** Chỉ áp dụng bóng rất nhẹ cho `navbar`, và bóng lớn kèm lớp phủ tối 40% cho lớp phủ (Modal, Dropdown, Popup).
- **Đường viền:** Chỉ áp dụng màu `outline` (tương phản tối thiểu 3:1) cho `input` và `slot-available`.

## Shapes

- `rounded.lg`: Khối lớn (Card, Modal, khung bản đồ, khung biểu đồ, Banner, Placeholder).
- `rounded.md`: Thành phần nhỏ (Nút, ô nhập, Badge, Chip, ô khung giờ, hộp thông báo).
- Hình tròn hoàn toàn chỉ dành cho ảnh đại diện (Avatar).

## Components

- **Buttons:** Khi đang xử lý, đổi nhãn sang văn bản trạng thái và đặt trạng thái vô hiệu hóa ở độ mờ 60%.
- **Forms:** Xếp dọc theo thứ tự `label` → `input` → `micro-text`. Khi có lỗi, thay `micro-text` bằng thông báo lỗi đậm màu `error`.
- **Focus:** Mọi phần tử tương tác hiển thị vòng focus màu `primary`, tách khỏi phần tử bằng một khoảng offset.
- **Slots:** Lưới ô 2 dòng (thời gian và giá trị). `slot-selected` luôn kèm chữ xác nhận; `slot-busy` gạch ngang chữ và vô hiệu hóa tương tác.
- **Chips:** Đang chọn dùng nền `booking` chữ `on-brand`; chưa chọn dùng `surface-muted` chữ `primary`.
- **Tables:** Tiêu đề `table-header`; các hàng xen kẽ `surface` và `table-row-alt`, hover đổi sang `background`.
- **Icons:** Nét đơn (`1.75px`), kích thước `16px` trong nút/badge/bảng và `20px` ở `navbar`/tiêu đề thẻ. Chỉ dùng để hỗ trợ nhận diện nhanh; nút chỉ có icon bắt buộc có nhãn truy cập (accessible label).
- **Placeholders & Empty/Error States:** Khung giữ chỗ dùng `placeholder` với chiều cao cố định và chữ căn giữa. Trạng thái rỗng/lỗi đặt trong `card` căn giữa, nêu rõ nguyên nhân và đúng một nút hành động khắc phục.
- **Micro-text:** Bắt buộc đặt dưới các nút hành động chính, ô nhập liệu, thẻ giá và biểu đồ để giải thích ngữ cảnh, định dạng hoặc đơn vị.

## Constraints

- Không dùng đường kẻ phân cách (`divider`, `<hr>`).
- Không dùng emoji hoặc hình minh họa phức tạp nếu cần thì dùng svg.
- Không dùng dấu gạch ngang dài (em dash) trong chuỗi giao diện.