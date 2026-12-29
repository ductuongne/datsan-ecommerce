'use client'

import { useState, type FormEvent } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Clock, MapPin, Store, X } from 'lucide-react'
import {
  Button,
  EmptyState,
  Input,
  MediaUploadButton,
  SectionCard,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
  Textarea,
  getButtonClassName,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { VIETNAM_PROVINCES } from '@/lib/geo'
import { createVenue, listMyVenues } from '@/features/booking-o2o/services/venue.service'
import { createShop } from '@/features/marketplace/services/shop.service'
import { useMyPartnerShop } from '@/features/marketplace/hooks/use-partner-shop'
import { useToast } from '@/providers/toast-provider'
import { useMe } from '../hooks/use-auth'

const VenuePinPicker = dynamic(
  () =>
    import('@/features/booking-o2o/components/venue-pin-picker').then(
      (m) => m.VenuePinPicker,
    ),
  { ssr: false, loading: () => <Skeleton className="h-60 w-full" rounded="lg" /> },
)

const REGISTER_TABS = [
  { value: 'VENUE', label: 'Đăng ký mở Cụm sân' },
  { value: 'SHOP', label: 'Đăng ký mở Gian hàng' },
] as const

export function PartnerRegisterView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()

  const isRegularUser = me?.role === 'USER'
  const [tab, setTab] = useState<'VENUE' | 'SHOP'>('VENUE')

  const myVenuesQuery = useQuery({
    queryKey: ['user', 'partner-register', 'venues'],
    queryFn: () => listMyVenues({ page: 1, limit: 10 }),
    enabled: isRegularUser,
  })
  const myShopQuery = useMyPartnerShop({ enabled: isRegularUser, staleTime: 0 })

  const [vName, setVName] = useState('')
  const [vPhone, setVPhone] = useState<string | null>(null)
  const [vProvince, setVProvince] = useState('TP. Hồ Chí Minh')
  const [vDistrict, setVDistrict] = useState('')
  const [vAddress, setVAddress] = useState('')
  const [vLat, setVLat] = useState(10.7769)
  const [vLng, setVLng] = useState(106.7009)
  const [vHasPin, setVHasPin] = useState(false)
  const [vOpen, setVOpen] = useState('06:00')
  const [vClose, setVClose] = useState('22:00')
  const [vDesc, setVDesc] = useState('')
  const [vAmenities, setVAmenities] = useState('Bãi đỗ xe, Đèn LED, Nước uống, Wifi')
  const [vImages, setVImages] = useState<string[]>([])
  const [vCounter, setVCounter] = useState(true)

  const [sName, setSName] = useState('')
  const [sPhone, setSPhone] = useState<string | null>(null)
  const [sProvince, setSProvince] = useState('TP. Hồ Chí Minh')
  const [sDistrict, setSDistrict] = useState('')
  const [sAddress, setSAddress] = useState('')
  const [sLat, setSLat] = useState(10.7769)
  const [sLng, setSLng] = useState(106.7009)
  const [sHasPin, setSHasPin] = useState(false)
  const [sOpen, setSOpen] = useState('08:00')
  const [sClose, setSClose] = useState('21:00')
  const [sLogo, setSLogo] = useState('/images/product-racket.png')
  const [sDelivery, setSDelivery] = useState(true)

  const [agreedTerms, setAgreedTerms] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const submitVenueMutation = useMutation({
    mutationFn: () =>
      createVenue({
        name: vName.trim(),
        phoneNumber: (vPhone ?? me?.phoneNumber ?? '').trim(),
        province: vProvince,
        district: vDistrict.trim(),
        fullAddress: vAddress.trim(),
        latitude: vLat,
        longitude: vLng,
        openTime: vOpen,
        closeTime: vClose,
        description: vDesc.trim(),
        amenities: vAmenities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        imageUrls: vImages,
        enableServiceCounter: vCounter,
      }),
    onSuccess: () => {
      setFormError(null)
      setAgreedTerms(false)
      void queryClient.invalidateQueries({ queryKey: ['user', 'partner-register', 'venues'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'shop'] })
      showToast('Đã gửi hồ sơ đăng ký cụm sân! Chờ Quản trị viên phê duyệt.', 'success')
    },
    onError: (err) => {
      setFormError(getApiErrorMessage(err, 'Không thể gửi hồ sơ cụm sân lúc này'))
    },
  })

  const submitShopMutation = useMutation({
    mutationFn: () =>
      createShop({
        name: sName.trim(),
        phoneNumber: (sPhone ?? me?.phoneNumber ?? '').trim(),
        province: sProvince,
        district: sDistrict.trim(),
        fullAddress: sAddress.trim(),
        latitude: sLat,
        longitude: sLng,
        openTime: sOpen,
        closeTime: sClose,
        logoUrl: sLogo,
        allowDelivery: sDelivery,
      }),
    onSuccess: () => {
      setFormError(null)
      setAgreedTerms(false)
      void queryClient.invalidateQueries({ queryKey: ['partner', 'shop'] })
      showToast('Đã gửi hồ sơ đăng ký gian hàng! Chờ Quản trị viên phê duyệt.', 'success')
    },
    onError: (err) => {
      setFormError(getApiErrorMessage(err, 'Không thể gửi hồ sơ gian hàng lúc này'))
    },
  })

  if (!me) {
    return <Skeleton className="h-[480px] w-full" rounded="lg" />
  }

  if (me.role !== 'USER') {
    return (
      <SectionCard
        title="Tài khoản của bạn đã được kích hoạt quyền Đối tác / Quản trị"
        description="Bạn có thể quản lý cụm sân và gian hàng trực tiếp trên cổng điều hành."
      >
        <div>
          <Link
            href={me.role === 'ADMIN' ? '/admin/dashboard' : '/partner/dashboard'}
            className={getButtonClassName({ variant: 'booking' })}
          >
            {me.role === 'ADMIN' ? 'Mở cổng Admin' : 'Mở cổng Đối tác'}
          </Link>
        </div>
      </SectionCard>
    )
  }

  if (myVenuesQuery.isLoading || myShopQuery.isLoading) {
    return <Skeleton className="h-[480px] w-full" rounded="lg" />
  }

  if (myVenuesQuery.isError || myShopQuery.isError) {
    const err = myVenuesQuery.error ?? myShopQuery.error
    return (
      <EmptyState
        title="Không thể tải trạng thái hồ sơ đối tác"
        description={getApiErrorMessage(err, 'Vui lòng thử lại sau.')}
        action={
          <Button
            variant="booking"
            onClick={() => {
              void myVenuesQuery.refetch()
              void myShopQuery.refetch()
            }}
          >
            Thử lại
          </Button>
        }
      />
    )
  }

  const myVenues = myVenuesQuery.data?.data ?? []
  const myShop = myShopQuery.data ?? null
  const pendingVenue = myVenues.find((v) => v.status === 'PENDING') ?? null
  const hasPendingOrExistingShop = Boolean(myShop)

  const handleSubmitVenue = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!agreedTerms) {
      setFormError('Vui lòng đồng ý với chính sách & điều khoản hợp tác Đối tác.')
      return
    }
    submitVenueMutation.mutate()
  }

  const handleSubmitShop = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!agreedTerms) {
      setFormError('Vui lòng đồng ý với chính sách & điều khoản hợp tác Đối tác.')
      return
    }
    submitShopMutation.mutate()
  }

  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Đăng ký mở Cụm sân / Gian hàng Đối tác"
        description="Điền đầy đủ thông tin cơ sở. Sau khi Quản trị viên phê duyệt, tài khoản của bạn sẽ tự động nâng cấp lên Đối tác và sân/gian hàng sẽ mở hoạt động ngay."
      >
        <Tabs
          items={REGISTER_TABS}
          value={tab}
          accent={tab === 'SHOP' ? 'shop' : 'booking'}
          onChange={(val) => {
            setFormError(null)
            setAgreedTerms(false)
            setTab(val as 'VENUE' | 'SHOP')
          }}
        />
      </SectionCard>

      {myVenues.length > 0 || myShop ? (
        <SectionCard title="Trạng thái hồ sơ đã gửi">
          <div className="flex flex-col gap-3">
            {myVenues.map((v) => (
              <div
                key={`v-${v.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle p-4 text-micro"
              >
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-booking" strokeWidth={1.75} />
                  <div>
                    <p className="text-body-bold font-bold text-primary">
                      Cụm sân: {v.name}
                    </p>
                    <p className="text-secondary">
                      {v.fullAddress} ({v.district}, {v.province})
                    </p>
                  </div>
                </div>
                <StatusBadge domain="venue" status={v.status} />
              </div>
            ))}
            {myShop ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle p-4 text-micro">
                <div className="flex items-start gap-3">
                  <Store className="mt-0.5 h-5 w-5 shrink-0 text-shop" strokeWidth={1.75} />
                  <div>
                    <p className="text-body-bold font-bold text-primary">
                      Gian hàng: {myShop.name}
                    </p>
                    <p className="text-secondary">
                      {myShop.fullAddress} ({myShop.district}, {myShop.province})
                    </p>
                  </div>
                </div>
                <StatusBadge domain="shop" status={myShop.status} />
              </div>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {tab === 'VENUE' ? (
        pendingVenue ? (
          <SectionCard>
            <div className="flex items-start gap-3 rounded-lg bg-booking-soft p-4 text-micro text-booking">
              <Clock className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={2} />
              <div>
                <p className="text-body-bold font-bold">
                  Hồ sơ cụm sân &quot;{pendingVenue.name}&quot; đang chờ Quản trị viên duyệt
                </p>
                <p className="mt-1 text-primary">
                  Sau khi được duyệt, tài khoản của bạn sẽ tự động nâng cấp lên Đối tác (vui
                  lòng đăng nhập lại để truy cập Cổng Đối tác và cấu hình sân con).
                </p>
              </div>
            </div>
          </SectionCard>
        ) : (
          <SectionCard title="Thông tin Cụm sân đăng ký">
            <form onSubmit={handleSubmitVenue} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Tên cụm sân"
                  value={vName}
                  onChange={(e) => setVName(e.target.value)}
                  placeholder="VD: Sân Cầu Lông Thủ Đức Arena"
                  required
                />
                <Input
                  label="Số điện thoại vận hành"
                  type="tel"
                  value={vPhone ?? me?.phoneNumber ?? ''}
                  onChange={(e) => setVPhone(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Tỉnh / Thành phố"
                  value={vProvince}
                  onChange={(e) => {
                    const nextProv = e.target.value
                    setVProvince(nextProv)
                    if (!vHasPin) {
                      const found = VIETNAM_PROVINCES.find((p) => p.name === nextProv)
                      if (found) {
                        setVLat(found.lat)
                        setVLng(found.lng)
                      }
                    }
                  }}
                  options={VIETNAM_PROVINCES.map((p) => ({ value: p.name, label: p.name }))}
                />
                <Input
                  label="Quận / Huyện"
                  value={vDistrict}
                  onChange={(e) => setVDistrict(e.target.value)}
                  placeholder="VD: TP. Thủ Đức, Quận 7..."
                  required
                />
              </div>

              <Input
                label="Địa chỉ chi tiết"
                value={vAddress}
                onChange={(e) => setVAddress(e.target.value)}
                placeholder="Số nhà, tên đường, phường/xã..."
                required
              />

              <VenuePinPicker
                latitude={vLat}
                longitude={vLng}
                onChange={({ lat, lng, addressHint }) => {
                  setVHasPin(true)
                  setVLat(lat)
                  setVLng(lng)
                  if (addressHint && !vAddress) setVAddress(addressHint)
                }}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Giờ mở cửa"
                  type="time"
                  value={vOpen}
                  onChange={(e) => setVOpen(e.target.value)}
                  required
                />
                <Input
                  label="Giờ đóng cửa"
                  type="time"
                  value={vClose}
                  onChange={(e) => setVClose(e.target.value)}
                  required
                />
              </div>

              <Textarea
                label="Mô tả cụm sân (loại sân, số sân con dự kiến, mặt sân...)"
                rows={3}
                value={vDesc}
                onChange={(e) => setVDesc(e.target.value)}
                placeholder="Tối thiểu 10 ký tự..."
                required
              />

              <Input
                label="Tiện ích (cách nhau bằng dấu phẩy)"
                value={vAmenities}
                onChange={(e) => setVAmenities(e.target.value)}
              />

              <div className="flex flex-col gap-3">
                <MediaUploadButton
                  folder="general"
                  label={`Tải ảnh thực tế cụm sân (${vImages.length}/5)`}
                  disabled={vImages.length >= 5}
                  onUploaded={(url) =>
                    setVImages((prev) => (prev.length < 5 ? [...prev, url] : prev))
                  }
                />
                {vImages.length > 0 ? (
                  <div className="flex flex-wrap gap-3">
                    {vImages.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="flex flex-col gap-1.5 rounded-lg bg-surface-subtle p-2"
                      >
                        <div className="relative h-20 w-28 overflow-hidden rounded-md bg-surface-muted">
                          <Image
                            src={url}
                            alt={`Ảnh sân ${idx + 1}`}
                            fill
                            unoptimized={url.startsWith('http')}
                            sizes="112px"
                            className="object-cover"
                          />
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setVImages((prev) => prev.filter((_, i) => i !== idx))}
                          leftIcon={<X className="h-4 w-4" strokeWidth={1.75} />}
                        >
                          Xóa
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              {!hasPendingOrExistingShop ? (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-md bg-surface-subtle p-3 text-micro text-primary">
                  <input
                    type="checkbox"
                    checked={vCounter}
                    onChange={(e) => setVCounter(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-booking"
                  />
                  <span>
                    <strong>Mở kèm quầy nước uống &amp; cho thuê dụng cụ tại sân</strong> (tự
                    động khởi tạo cửa hàng nội bộ và kích hoạt đồng thời khi cụm sân được duyệt).
                  </span>
                </label>
              ) : null}

              <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md bg-surface-subtle p-3 text-micro text-primary">
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-booking"
                />
                <span>
                  Tôi cam kết thông tin chính xác và đồng ý với chính sách hoa hồng sàn (10% đặt
                  sân) cùng{' '}
                  <Link
                    href="/chinh-sach-bao-mat"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-booking underline"
                  >
                    Chính sách bảo mật
                  </Link>
                  .
                </span>
              </label>

              {formError ? <p className="text-micro font-bold text-error">{formError}</p> : null}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="booking"
                  size="cta"
                  isLoading={submitVenueMutation.isPending}
                  loadingText="Đang gửi hồ sơ..."
                >
                  Gửi hồ sơ đăng ký Cụm sân
                </Button>
              </div>
            </form>
          </SectionCard>
        )
      ) : hasPendingOrExistingShop ? (
        <SectionCard>
          <div className="flex items-start gap-3 rounded-lg bg-shop-soft p-4 text-micro text-shop">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={2} />
            <div>
              <p className="text-body-bold font-bold">
                Bạn đã đăng ký gian hàng &quot;{myShop?.name}&quot;
              </p>
              <p className="mt-1 text-primary">
                Mỗi đối tác sở hữu tối đa 1 gian hàng. Vui lòng đợi Quản trị viên phê duyệt để
                tự động nâng cấp lên quyền Đối tác.
              </p>
            </div>
          </div>
        </SectionCard>
      ) : (
        <SectionCard title="Thông tin Gian hàng dụng cụ đăng ký">
          <form onSubmit={handleSubmitShop} className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative h-20 w-20 overflow-hidden rounded-lg bg-surface-subtle">
                <Image
                  src={sLogo}
                  alt="Logo gian hàng"
                  fill
                  unoptimized={sLogo.startsWith('http')}
                  className="object-cover"
                />
              </div>
              <MediaUploadButton
                folder="general"
                label="Tải logo / ảnh mặt bằng shop"
                onUploaded={setSLogo}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Tên gian hàng"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="VD: Saigon Pro Sport Gear"
                required
              />
              <Input
                label="Số điện thoại liên hệ"
                type="tel"
                value={sPhone ?? me?.phoneNumber ?? ''}
                onChange={(e) => setSPhone(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Tỉnh / Thành phố"
                value={sProvince}
                onChange={(e) => {
                  const nextProv = e.target.value
                  setSProvince(nextProv)
                  if (!sHasPin) {
                    const found = VIETNAM_PROVINCES.find((p) => p.name === nextProv)
                    if (found) {
                      setSLat(found.lat)
                      setSLng(found.lng)
                    }
                  }
                }}
                options={VIETNAM_PROVINCES.map((p) => ({ value: p.name, label: p.name }))}
              />
              <Input
                label="Quận / Huyện"
                value={sDistrict}
                onChange={(e) => setSDistrict(e.target.value)}
                placeholder="VD: Quận 1, Quận Cầu Giấy..."
                required
              />
            </div>

            <Input
              label="Địa chỉ cửa hàng / kho hàng"
              value={sAddress}
              onChange={(e) => setSAddress(e.target.value)}
              placeholder="Số nhà, tên đường, phường/xã..."
              required
            />

            <VenuePinPicker
              latitude={sLat}
              longitude={sLng}
              onChange={({ lat, lng, addressHint }) => {
                setSHasPin(true)
                setSLat(lat)
                setSLng(lng)
                if (addressHint && !sAddress) setSAddress(addressHint)
              }}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Giờ mở cửa"
                type="time"
                value={sOpen}
                onChange={(e) => setSOpen(e.target.value)}
                required
              />
              <Input
                label="Giờ đóng cửa"
                type="time"
                value={sClose}
                onChange={(e) => setSClose(e.target.value)}
                required
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-md bg-surface-subtle p-3 text-micro font-bold text-primary">
              <input
                type="checkbox"
                checked={sDelivery}
                onChange={(e) => setSDelivery(e.target.checked)}
                className="h-4 w-4 accent-shop"
              />
              <span>Hỗ trợ đóng gói &amp; giao hàng dụng cụ tận nơi</span>
            </label>

            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md bg-surface-subtle p-3 text-micro text-primary">
              <input
                type="checkbox"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-shop"
              />
              <span>
                Tôi cam kết thông tin chính xác và đồng ý với chính sách hoa hồng sàn cùng{' '}
                <Link
                  href="/chinh-sach-bao-mat"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-booking underline"
                >
                  Chính sách bảo mật
                </Link>
                .
              </span>
            </label>

            {formError ? <p className="text-micro font-bold text-error">{formError}</p> : null}

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="shop"
                size="cta"
                isLoading={submitShopMutation.isPending}
                loadingText="Đang gửi hồ sơ..."
              >
                Gửi hồ sơ đăng ký Gian hàng
              </Button>
            </div>
          </form>
        </SectionCard>
      )}
    </div>
  )
}
