'use client'

import { useState } from 'react'
import { AlertCircle, CheckCircle2, Search, ShieldAlert } from 'lucide-react'
import {
  Badge,
  Button,
  Chip,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  Textarea,
} from '@/components/ui'
import { formatVnd } from '@/lib/format'

export function UiPreviewClient() {
  const [selectedChip, setSelectedChip] = useState('FOOTBALL')
  const [tabValue, setTabValue] = useState('booking')
  const [page, setPage] = useState(2)
  const [modalOpen, setModalOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8">
      <section className="rounded-lg bg-surface p-6">
        <h1 className="text-h2 font-bold text-primary md:text-h1">
          UI Preview - Kiểm chuẩn DESIGN.md (Phase 0)
        </h1>
        <p className="mt-2 max-w-3xl text-body text-secondary">
          Trang xem nhanh toàn bộ UI Primitives tĩnh, zero-motion, không đường kẻ phân cách,
          tách biệt nhánh màu Booking (#047857) và Shop (#C2410C).
        </p>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <h2 className="text-h2 font-bold text-primary">1. Buttons & Badges & Chips</h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="booking">Đặt sân ngay</Button>
          <Button variant="shop">Mua dụng cụ</Button>
          <Button variant="secondary">Nút phụ</Button>
          <Button variant="danger">Hủy giữ chỗ</Button>
          <Button variant="booking" isLoading loadingText="Đang giữ chỗ...">
            Đang xử lý
          </Button>
        </div>

        <div className="flex flex-wrap gap-3">
          <Badge variant="success" icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />}>
            Thành công
          </Badge>
          <Badge variant="neutral">Chờ xử lý</Badge>
          <Badge variant="error" icon={<AlertCircle className="h-4 w-4" strokeWidth={1.75} />}>
            Từ chối
          </Badge>
          <Badge variant="shop">Shop nổi bật</Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          {['FOOTBALL', 'BADMINTON', 'PICKLEBALL'].map((sport) => (
            <Chip
              key={sport}
              selected={selectedChip === sport}
              onClick={() => setSelectedChip(sport)}
            >
              {sport}
            </Chip>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <h2 className="text-h2 font-bold text-primary">2. Inputs, Select, Textarea</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            label="Số tiền nạp ví"
            defaultValue="500000"
            className="font-mono tabular-nums"
            microText="Tối thiểu 10.000 đ cho mỗi lần nạp VietQR."
          />
          <Input
            label="Mã giảm giá (trạng thái lỗi)"
            defaultValue="INVALID99"
            error="Mã giảm giá đã hết hạn hoặc không áp dụng cho khung giờ này."
          />
          <Select
            label="Chọn tỉnh, thành phố"
            defaultValue="hcm"
            options={[
              { value: 'hcm', label: 'TP. Hồ Chí Minh' },
              { value: 'hn', label: 'TP. Hà Nội' },
              { value: 'dn', label: 'TP. Đà Nẵng' },
            ]}
            microText="Đồng bộ danh sách 63 tỉnh, thành."
          />
          <Textarea
            label="Ghi chú đặt sân"
            placeholder="Ví dụ: Cần thuê thêm 2 vợt cầu lông..."
            rows={2}
            microText="Tối đa 500 ký tự."
          />
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <h2 className="text-h2 font-bold text-primary">
          3. Lưới chọn khung giờ Slot & Banner Check-in 64px
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            className="flex h-16 cursor-pointer flex-col items-start justify-center rounded-md border border-outline bg-surface px-4 text-left hover:bg-booking-soft"
          >
            <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
              07:00 - 08:00
            </span>
            <span className="font-mono text-micro tabular-nums text-secondary">
              {formatVnd('180000')} - Trống
            </span>
          </button>

          <button
            type="button"
            className="flex h-16 cursor-pointer flex-col items-start justify-center rounded-md bg-booking px-4 text-left text-on-brand"
          >
            <span className="font-mono text-body-bold font-bold tabular-nums">
              18:00 - 19:00
            </span>
            <span className="font-mono text-micro tabular-nums">
              {formatVnd('320000')} - Đã chọn
            </span>
          </button>

          <button
            type="button"
            disabled
            className="flex h-16 cursor-not-allowed flex-col items-start justify-center rounded-md bg-surface-muted px-4 text-left text-secondary"
          >
            <span className="font-mono text-body tabular-nums line-through">
              19:00 - 20:00
            </span>
            <span className="font-mono text-micro tabular-nums">
              {formatVnd('320000')} - Đã đặt
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex h-16 items-center gap-3 rounded-lg bg-booking px-5 text-h2 font-bold text-on-brand">
            <CheckCircle2 className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            <span>VÉ HỢP LỆ - CHECK-IN THÀNH CÔNG</span>
          </div>
          <div className="flex h-16 items-center gap-3 rounded-lg bg-error px-5 text-h2 font-bold text-on-brand">
            <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            <span>VÉ KHÔNG HỢP LỆ HOẶC ĐÃ SỬ DỤNG</span>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <h2 className="text-h2 font-bold text-primary">
          4. Tabs, Pagination, Modal, ConfirmDialog, Table, Skeleton & EmptyState
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <Tabs
            items={[
              { value: 'booking', label: 'Đặt sân O2O' },
              { value: 'shop', label: 'Sàn dụng cụ' },
            ]}
            value={tabValue}
            onChange={setTabValue}
            accent={tabValue === 'shop' ? 'shop' : 'booking'}
          />
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Mở Modal
            </Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              Mở ConfirmDialog
            </Button>
          </div>
        </div>

        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Mã</TableHeaderCell>
              <TableHeaderCell>Nội dung</TableHeaderCell>
              <TableHeaderCell>Số tiền</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell className="font-mono font-bold tabular-nums">BK-20261218-01</TableCell>
              <TableCell>Đặt sân bóng đá 7 người</TableCell>
              <TableCell className="font-mono font-bold tabular-nums">
                {formatVnd('320000')}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-mono font-bold tabular-nums">ORD-20261218-02</TableCell>
              <TableCell>Thuê vợt cầu lông tại sân</TableCell>
              <TableCell className="font-mono font-bold tabular-nums">
                {formatVnd('60000')}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <Pagination page={page} totalPages={5} onPageChange={setPage} />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
            <p className="text-label font-bold text-primary">Skeleton tĩnh (Zero-motion)</p>
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-24 w-full" rounded="lg" />
          </div>
          <EmptyState
            icon={<Search className="h-5 w-5" strokeWidth={1.75} />}
            title="Không tìm thấy kết quả"
            description="Thử thay đổi bộ môn hoặc mở rộng bán kính tìm kiếm."
            action={<Button variant="booking">Đặt lại bộ lọc</Button>}
          />
        </div>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Hộp thoại mẫu"
        description="Hiển thị lớp phủ tối 40% và bóng lớn theo DESIGN.md."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Đóng
            </Button>
            <Button variant="booking" onClick={() => setModalOpen(false)}>
              Xác nhận
            </Button>
          </>
        }
      >
        <p className="text-body text-secondary">
          Nội dung hộp thoại tuân thủ khoảng cách 16px - 24px và nút đóng 44px.
        </p>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title="Xác nhận hủy giữ chỗ"
        message="Bạn có chắc chắn muốn hủy giữ chỗ ca sân này không?"
        confirmText="Hủy giữ chỗ"
        confirmVariant="danger"
      />
    </main>
  )
}
