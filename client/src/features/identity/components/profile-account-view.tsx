'use client'

import { useState, type ChangeEvent, type FormEvent } from 'react'
import Image from 'next/image'
import { useQuery } from '@tanstack/react-query'
import { MapPin, Pencil, Plus, QrCode, Star, Trash2, Upload, Wallet } from 'lucide-react'
import {
  Badge,
  Button,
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
} from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import { VIETNAM_PROVINCES } from '@/lib/geo'
import { uploadMediaFile } from '@/lib/upload'
import { useToast } from '@/providers/toast-provider'
import { WalletTopupModal } from '@/features/match-payment/components/wallet-topup-modal'
import { getMyWallet, listMyTransactions } from '@/features/match-payment/services/payment.service'
import { changePasswordSchema } from '../schemas/auth.schema'
import { addressSchema, updateProfileSchema } from '../schemas/profile.schema'
import { useChangePassword } from '../hooks/use-auth'
import {
  useAddAddress,
  useDeleteAddress,
  useMyAddresses,
  useMyProfile,
  useSetDefaultAddress,
  useUpdateAddress,
  useUpdateProfile,
} from '../hooks/use-profile'
import type { UserAddress } from '@/types/auth'
import type { TransactionType } from '@/types/match'

const TX_TYPE_LABELS: Record<TransactionType, string> = {
  PAYMENT: 'Thanh toán',
  WALLET_TOPUP: 'Nạp ví VietQR',
  WALLET_REFUND: 'Hoàn tiền ví',
}

export function ProfileAccountView() {
  const { showToast } = useToast()

  const profileQuery = useMyProfile()
  const addressesQuery = useMyAddresses()
  const walletQuery = useQuery({
    queryKey: ['wallet', 'balance'],
    queryFn: getMyWallet,
  })

  const [txTab, setTxTab] = useState<'ALL' | TransactionType>('ALL')
  const [txPage, setTxPage] = useState(1)

  const txQuery = useQuery({
    queryKey: ['wallet', 'transactions', txTab, txPage],
    queryFn: () =>
      listMyTransactions({
        page: txPage,
        limit: 8,
        transactionType: txTab === 'ALL' ? undefined : txTab,
      }),
  })

  const updateProfileMutation = useUpdateProfile()
  const changePasswordMutation = useChangePassword()
  const addAddressMutation = useAddAddress()
  const updateAddressMutation = useUpdateAddress()
  const setDefaultAddressMutation = useSetDefaultAddress()
  const deleteAddressMutation = useDeleteAddress()

  const [topupOpen, setTopupOpen] = useState(false)
  const [fullNameInput, setFullNameInput] = useState<string | null>(null)
  const [phoneInput, setPhoneInput] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({})

  const [pwOpen, setPwOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [pwError, setPwError] = useState<string | null>(null)

  const [addrModalOpen, setAddrModalOpen] = useState(false)
  const [editingAddr, setEditingAddr] = useState<UserAddress | null>(null)
  const [addrLabel, setAddrLabel] = useState('')
  const [addrRecipient, setAddrRecipient] = useState('')
  const [addrPhone, setAddrPhone] = useState('')
  const [addrStreet, setAddrStreet] = useState('')
  const [addrWard, setAddrWard] = useState('')
  const [addrDistrict, setAddrDistrict] = useState('')
  const [addrProvince, setAddrProvince] = useState(VIETNAM_PROVINCES[0]?.name ?? 'TP. Hồ Chí Minh')
  const [addrIsDefault, setAddrIsDefault] = useState(false)
  const [addrErrors, setAddrErrors] = useState<Record<string, string>>({})

  const [deletingAddrId, setDeletingAddrId] = useState<string | null>(null)

  const profile = profileQuery.data
  const currentBalance = walletQuery.data?.walletBalance ?? profile?.walletBalance ?? '0'
  const effectiveFullName = fullNameInput ?? profile?.fullName ?? ''
  const effectivePhone = phoneInput ?? profile?.phoneNumber ?? ''

  const handleProfileSave = async (event: FormEvent) => {
    event.preventDefault()
    setProfileErrors({})

    const parsed = updateProfileSchema.safeParse({
      fullName: effectiveFullName,
      phoneNumber: effectivePhone,
    })
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '')
        if (key && !nextErrors[key]) nextErrors[key] = issue.message
      }
      setProfileErrors(nextErrors)
      return
    }

    try {
      await updateProfileMutation.mutateAsync(parsed.data)
      showToast('Đã cập nhật hồ sơ cá nhân', 'success')
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Cập nhật hồ sơ thất bại',
        'error',
      )
    }
  }

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setAvatarUploading(true)
    try {
      const uploaded = await uploadMediaFile(file, 'avatars')
      await updateProfileMutation.mutateAsync({ avatarUrl: uploaded.url })
      showToast('Đã cập nhật ảnh đại diện', 'success')
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Tải ảnh đại diện thất bại',
        'error',
      )
    } finally {
      setAvatarUploading(false)
      event.target.value = ''
    }
  }

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault()
    setPwError(null)
    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword: confirmNewPassword,
    })
    if (!parsed.success) {
      setPwError(parsed.error.issues[0]?.message ?? 'Thông tin mật khẩu chưa hợp lệ')
      return
    }
    try {
      await changePasswordMutation.mutateAsync({
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
      })
      showToast('Đổi mật khẩu thành công', 'success')
      setPwOpen(false)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
    } catch (err) {
      setPwError(err instanceof ApiClientError ? err.message : 'Đổi mật khẩu thất bại')
    }
  }

  const openAddressModal = (addr?: UserAddress) => {
    setAddrErrors({})
    if (addr) {
      setEditingAddr(addr)
      setAddrLabel(addr.label ?? '')
      setAddrRecipient(addr.recipientName)
      setAddrPhone(addr.phoneNumber)
      setAddrStreet(addr.street)
      setAddrWard(addr.ward)
      setAddrDistrict(addr.district)
      setAddrProvince(addr.province)
      setAddrIsDefault(addr.isDefault)
    } else {
      setEditingAddr(null)
      setAddrLabel('')
      setAddrRecipient(profile?.fullName ?? '')
      setAddrPhone(profile?.phoneNumber ?? '')
      setAddrStreet('')
      setAddrWard('')
      setAddrDistrict('')
      setAddrProvince(VIETNAM_PROVINCES[0]?.name ?? 'TP. Hồ Chí Minh')
      setAddrIsDefault((addressesQuery.data?.length ?? 0) === 0)
    }
    setAddrModalOpen(true)
  }

  const handleSaveAddress = async (event: FormEvent) => {
    event.preventDefault()
    setAddrErrors({})
    const parsed = addressSchema.safeParse({
      label: addrLabel || undefined,
      recipientName: addrRecipient,
      phoneNumber: addrPhone,
      street: addrStreet,
      ward: addrWard,
      district: addrDistrict,
      province: addrProvince,
      isDefault: addrIsDefault,
    })
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '')
        if (key && !nextErrors[key]) nextErrors[key] = issue.message
      }
      setAddrErrors(nextErrors)
      return
    }

    try {
      if (editingAddr) {
        await updateAddressMutation.mutateAsync({
          addressId: editingAddr.id,
          payload: parsed.data,
        })
        showToast('Đã cập nhật địa chỉ', 'success')
      } else {
        await addAddressMutation.mutateAsync(parsed.data)
        showToast('Đã thêm địa chỉ mới', 'success')
      }
      setAddrModalOpen(false)
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Lưu địa chỉ thất bại',
        'error',
      )
    }
  }

  const handleConfirmDeleteAddress = async () => {
    if (!deletingAddrId) return
    try {
      await deleteAddressMutation.mutateAsync(deletingAddrId)
      showToast('Đã xóa địa chỉ', 'success')
      setDeletingAddrId(null)
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Không thể xóa địa chỉ',
        'error',
      )
    }
  }

  if (profileQuery.isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-40 w-full" rounded="lg" />
        <Skeleton className="h-72 w-full" rounded="lg" />
        <Skeleton className="h-64 w-full" rounded="lg" />
      </div>
    )
  }

  if (profileQuery.isError) {
    return (
      <EmptyState
        title="Không thể tải thông tin tài khoản"
        description={
          profileQuery.error instanceof ApiClientError
            ? profileQuery.error.message
            : 'Vui lòng thử lại sau.'
        }
        action={
          <Button variant="booking" onClick={() => void profileQuery.refetch()}>
            Thử lại
          </Button>
        }
      />
    )
  }

  const transactions = txQuery.data?.data ?? []
  const txMeta = txQuery.data?.meta
  const addresses = addressesQuery.data ?? []

  return (
    <div className="flex flex-col gap-6">
      <section className="grid grid-cols-1 gap-6 rounded-lg bg-primary p-6 text-on-brand md:grid-cols-12">
        <div className="flex flex-col justify-between gap-4 md:col-span-7">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-booking text-on-brand">
              <Wallet className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <div>
              <p className="text-label font-bold text-surface-muted">Số dư Ví DatSanVN</p>
              <p className="font-mono text-h1 font-bold tabular-nums text-on-brand">
                {formatVnd(currentBalance)}
              </p>
            </div>
          </div>
          <p className="text-micro text-surface-muted">
            Thanh toán tức thì cho đặt sân, chia tiền kèo và mua dụng cụ. Cộng tiền tự động qua
            VietQR.
          </p>
        </div>

        <div className="flex flex-col justify-end gap-3 md:col-span-5 md:items-end">
          <Button
            variant="booking"
            size="cta"
            onClick={() => setTopupOpen(true)}
            leftIcon={<QrCode className="h-4 w-4" strokeWidth={1.75} />}
          >
            Nạp ví VietQR
          </Button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form onSubmit={handleProfileSave} className="rounded-lg bg-surface p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative h-14 w-14 overflow-hidden rounded-full bg-surface-muted">
                {profile?.avatarUrl ? (
                  <Image
                    src={profile.avatarUrl}
                    alt={profile.fullName}
                    fill
                    unoptimized
                    sizes="56px"
                    className="object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-h2 font-bold text-secondary">
                    {profile?.fullName?.slice(0, 1).toUpperCase() ?? 'U'}
                  </span>
                )}
              </div>
              <div>
                <h1 className="text-h2 font-bold text-primary">Hồ sơ cá nhân</h1>
                <p className="text-micro text-secondary">{profile?.email}</p>
              </div>
            </div>

            <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md bg-surface-muted px-3 text-label font-bold text-primary hover:bg-surface-muted-hover">
              <Upload className="h-4 w-4" strokeWidth={1.75} />
              <span>{avatarUploading ? 'Đang tải...' : 'Đổi ảnh'}</span>
              <input
                type="file"
                accept="image/*"
                disabled={avatarUploading}
                onChange={handleAvatarChange}
                className="hidden"
              />
            </label>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Họ và tên"
              value={effectiveFullName}
              onChange={(e) => setFullNameInput(e.target.value)}
              error={profileErrors.fullName}
            />
            <Input
              label="Số điện thoại"
              value={effectivePhone}
              onChange={(e) => setPhoneInput(e.target.value)}
              error={profileErrors.phoneNumber}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="booking"
              isLoading={updateProfileMutation.isPending}
              loadingText="Đang lưu..."
            >
              Lưu thay đổi
            </Button>
            <Button variant="secondary" onClick={() => setPwOpen(true)}>
              Đổi mật khẩu
            </Button>
          </div>
        </form>

        <div className="flex flex-col justify-between gap-4 rounded-lg bg-surface p-6 lg:col-span-5">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-h2 font-bold text-primary">Sổ địa chỉ</h2>
              <Button
                variant="secondary"
                onClick={() => openAddressModal()}
                leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
              >
                Thêm
              </Button>
            </div>

            {addressesQuery.isLoading ? (
              <Skeleton className="h-28 w-full" />
            ) : addresses.length === 0 ? (
              <p className="rounded-md bg-surface-subtle p-4 text-micro text-secondary">
                Bạn chưa lưu địa chỉ giao hàng nào.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="flex flex-col gap-2 rounded-md bg-surface-subtle p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-body-bold font-bold text-primary">
                        {addr.label || addr.recipientName}
                      </span>
                      {addr.isDefault ? <Badge variant="success">Mặc định</Badge> : null}
                    </div>
                    <p className="text-micro text-primary">
                      {addr.recipientName} - {addr.phoneNumber}
                    </p>
                    <p className="flex items-start gap-1.5 text-micro text-secondary">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>
                        {addr.street}, {addr.ward}, {addr.district}, {addr.province}
                      </span>
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {!addr.isDefault ? (
                        <Button
                          variant="ghost"
                          disabled={setDefaultAddressMutation.isPending}
                          onClick={() =>
                            setDefaultAddressMutation.mutate(addr.id, {
                              onError: (err) => {
                                showToast(
                                  err instanceof ApiClientError
                                    ? err.message
                                    : 'Không thể đặt địa chỉ mặc định',
                                  'error',
                                )
                              },
                            })
                          }
                          leftIcon={<Star className="h-4 w-4" strokeWidth={1.75} />}
                        >
                          Đặt mặc định
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        onClick={() => openAddressModal(addr)}
                        leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Sửa
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setDeletingAddrId(addr.id)}
                        leftIcon={<Trash2 className="h-4 w-4 text-error" strokeWidth={1.75} />}
                      >
                        Xóa
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-h2 font-bold text-primary">Lịch sử giao dịch</h2>
            <p className="mt-1 text-micro text-secondary">
              Theo dõi biến động ví, thanh toán đặt sân và đơn hàng dụng cụ.
            </p>
          </div>
          <Tabs
            items={[
              { value: 'ALL', label: 'Tất cả' },
              { value: 'WALLET_TOPUP', label: 'Nạp ví' },
              { value: 'PAYMENT', label: 'Thanh toán' },
              { value: 'WALLET_REFUND', label: 'Hoàn tiền' },
            ]}
            value={txTab}
            onChange={(val) => {
              setTxTab(val as 'ALL' | TransactionType)
              setTxPage(1)
            }}
          />
        </div>

        {txQuery.isLoading ? (
          <Skeleton className="h-48 w-full" rounded="lg" />
        ) : txQuery.isError ? (
          <EmptyState
            title="Không thể tải lịch sử giao dịch"
            description={
              txQuery.error instanceof ApiClientError
                ? txQuery.error.message
                : 'Vui lòng thử lại sau.'
            }
            action={
              <Button variant="booking" onClick={() => void txQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : transactions.length === 0 ? (
          <EmptyState
            title="Chưa có giao dịch nào"
            description="Lịch sử nạp ví và thanh toán của bạn sẽ hiển thị tại đây."
            action={
              <Button variant="booking" onClick={() => setTopupOpen(true)}>
                Nạp ví ngay
              </Button>
            }
          />
        ) : (
          <>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Mã tham chiếu</TableHeaderCell>
                  <TableHeaderCell>Loại giao dịch</TableHeaderCell>
                  <TableHeaderCell>Số tiền</TableHeaderCell>
                  <TableHeaderCell>Trạng thái</TableHeaderCell>
                  <TableHeaderCell>Thời gian</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="font-mono font-bold tabular-nums">
                      {tx.providerTransId}
                    </TableCell>
                    <TableCell>{TX_TYPE_LABELS[tx.transactionType]}</TableCell>
                    <TableCell className="font-mono font-bold tabular-nums">
                      {formatVnd(tx.amount)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          tx.status === 'PAID'
                            ? 'success'
                            : tx.status === 'FAILED'
                              ? 'error'
                              : 'neutral'
                        }
                      >
                        {tx.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono tabular-nums text-secondary">
                      {formatDateTimeVi(tx.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {txMeta ? (
              <Pagination
                page={txMeta.page}
                totalPages={txMeta.totalPages}
                onPageChange={setTxPage}
              />
            ) : null}
          </>
        )}
      </section>

      <WalletTopupModal
        open={topupOpen}
        onClose={() => setTopupOpen(false)}
        currentBalance={currentBalance}
      />

      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title="Đổi mật khẩu"
        description="Cập nhật mật khẩu mới cho tài khoản của bạn."
      >
        {pwError ? (
          <div className="mb-4 rounded-md bg-error-soft p-3 text-micro font-bold text-error">
            {pwError}
          </div>
        ) : null}
        <form onSubmit={handleChangePassword} className="flex flex-col gap-4">
          <Input
            label="Mật khẩu hiện tại"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            label="Mật khẩu mới"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Input
            label="Xác nhận mật khẩu mới"
            type="password"
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPwOpen(false)}>
              Hủy
            </Button>
            <Button
              type="submit"
              variant="booking"
              isLoading={changePasswordMutation.isPending}
              loadingText="Đang cập nhật..."
            >
              Lưu mật khẩu
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={addrModalOpen}
        onClose={() => setAddrModalOpen(false)}
        title={editingAddr ? 'Cập nhật địa chỉ' : 'Thêm địa chỉ mới'}
      >
        <form onSubmit={handleSaveAddress} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nhãn (tùy chọn)"
              value={addrLabel}
              onChange={(e) => setAddrLabel(e.target.value)}
              placeholder="Nhà riêng, Công ty..."
              error={addrErrors.label}
            />
            <Input
              label="Tên người nhận"
              value={addrRecipient}
              onChange={(e) => setAddrRecipient(e.target.value)}
              error={addrErrors.recipientName}
            />
            <Input
              label="Số điện thoại"
              value={addrPhone}
              onChange={(e) => setAddrPhone(e.target.value)}
              error={addrErrors.phoneNumber}
            />
            <Select
              label="Tỉnh / Thành phố"
              value={addrProvince}
              onChange={(e) => setAddrProvince(e.target.value)}
              options={VIETNAM_PROVINCES.map((p) => ({ value: p.name, label: p.name }))}
              error={addrErrors.province}
            />
            <Input
              label="Quận / Huyện"
              value={addrDistrict}
              onChange={(e) => setAddrDistrict(e.target.value)}
              error={addrErrors.district}
            />
            <Input
              label="Phường / Xã"
              value={addrWard}
              onChange={(e) => setAddrWard(e.target.value)}
              error={addrErrors.ward}
            />
          </div>
          <Input
            label="Số nhà, tên đường"
            value={addrStreet}
            onChange={(e) => setAddrStreet(e.target.value)}
            error={addrErrors.street}
          />
          <label className="flex cursor-pointer items-center gap-2 text-label font-bold text-primary">
            <input
              type="checkbox"
              checked={addrIsDefault}
              disabled={Boolean(editingAddr?.isDefault)}
              onChange={(e) => setAddrIsDefault(e.target.checked)}
              className="h-4 w-4 disabled:opacity-50"
            />
            <span>Đặt làm địa chỉ mặc định</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddrModalOpen(false)}>
              Hủy
            </Button>
            <Button
              type="submit"
              variant="booking"
              isLoading={addAddressMutation.isPending || updateAddressMutation.isPending}
              loadingText="Đang lưu..."
            >
              Lưu địa chỉ
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingAddrId)}
        onClose={() => setDeletingAddrId(null)}
        onConfirm={handleConfirmDeleteAddress}
        title="Xác nhận xóa địa chỉ"
        message="Bạn có chắc chắn muốn xóa địa chỉ giao hàng này khỏi sổ địa chỉ?"
        confirmText="Xóa địa chỉ"
        confirmVariant="danger"
        isSubmitting={deleteAddressMutation.isPending}
      />
    </div>
  )
}
