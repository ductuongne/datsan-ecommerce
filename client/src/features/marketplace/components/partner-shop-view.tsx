'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Upload } from 'lucide-react'
import { Badge, Button, EmptyState, Input, Select, Skeleton, StatusBadge } from '@/components/ui'
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import { formatTimeShort } from '@/lib/format'
import { resolveVietnamProvinceName, VIETNAM_PROVINCES } from '@/lib/geo'
import { uploadMediaFile } from '@/lib/upload'
import { useToast } from '@/providers/toast-provider'
import { createShop, getMyShop, updateShop } from '../services/shop.service'

const VenuePinPicker = dynamic(
  () =>
    import('@/features/booking-o2o/components/venue-pin-picker').then(
      (m) => m.VenuePinPicker,
    ),
  { ssr: false, loading: () => <Skeleton className="h-60 w-full" rounded="lg" /> },
)

export function PartnerShopView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const shopQuery = useQuery({
    queryKey: ['partner', 'shop', 'me'],
    queryFn: async () => {
      try {
        return await getMyShop()
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) {
          return null
        }
        throw err
      }
    },
  })

  const shop = shopQuery.data

  const [name, setName] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState<string | null>(null)
  const [province, setProvince] = useState<string | null>(null)
  const [district, setDistrict] = useState<string | null>(null)
  const [fullAddress, setFullAddress] = useState<string | null>(null)
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)
  const [openTime, setOpenTime] = useState<string | null>(null)
  const [closeTime, setCloseTime] = useState<string | null>(null)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [allowDelivery, setAllowDelivery] = useState<boolean | null>(null)
  const [uploading, setUploading] = useState(false)

  const resolvedName = name ?? shop?.name ?? ''
  const resolvedPhone = phoneNumber ?? shop?.phoneNumber ?? ''
  const resolvedProvince =
    province ??
    (shop?.province ? resolveVietnamProvinceName(shop.province) : null) ??
    VIETNAM_PROVINCES[0].name
  const resolvedDistrict = district ?? shop?.district ?? ''
  const resolvedAddress = fullAddress ?? shop?.fullAddress ?? ''
  const resolvedLat = latitude ?? (shop ? Number(shop.latitude) : 10.7769)
  const resolvedLng = longitude ?? (shop ? Number(shop.longitude) : 106.7009)
  const resolvedOpen = openTime ?? (shop ? formatTimeShort(shop.openTime) : '08:00')
  const resolvedClose = closeTime ?? (shop ? formatTimeShort(shop.closeTime) : '21:00')
  const resolvedLogo = logoUrl ?? shop?.logoUrl ?? '/images/product-racket.png'
  const resolvedDelivery = allowDelivery ?? shop?.allowDelivery ?? true

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: resolvedName.trim(),
        phoneNumber: resolvedPhone.trim(),
        province: resolvedProvince,
        district: resolvedDistrict.trim(),
        fullAddress: resolvedAddress.trim(),
        latitude: resolvedLat,
        longitude: resolvedLng,
        openTime: resolvedOpen,
        closeTime: resolvedClose,
        logoUrl: resolvedLogo,
        allowDelivery: resolvedDelivery,
      }
      if (shop) {
        return updateShop(shop.id, payload)
      }
      return createShop(payload)
    },
    onSuccess: () => {
      setName(null)
      setPhoneNumber(null)
      setProvince(null)
      setDistrict(null)
      setFullAddress(null)
      setLatitude(null)
      setLongitude(null)
      setOpenTime(null)
      setCloseTime(null)
      setLogoUrl(null)
      setAllowDelivery(null)
      void queryClient.invalidateQueries({ queryKey: ['partner', 'shop'] })
      showToast(shop ? 'Đã cập nhật thông tin gian hàng' : 'Đã tạo gian hàng mới', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể lưu gian hàng')
      showToast(msg, 'error')
    },
  })

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadMediaFile(file, 'shops')
      setLogoUrl(res.url)
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Tải logo thất bại')
      showToast(msg, 'error')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  if (shopQuery.isLoading) {
    return <Skeleton className="h-96 w-full" rounded="lg" />
  }

  if (shopQuery.isError) {
    return (
      <EmptyState
        title="Không thể tải thông tin gian hàng"
        description={getApiErrorMessage(shopQuery.error, 'Vui lòng thử lại sau.')}
        action={
          <Button variant="shop" onClick={() => void shopQuery.refetch()}>
            Thử lại
          </Button>
        }
      />
    )
  }

  const isSuspended = shop?.status === 'SUSPENDED'
  const willTriggerReapproval =
    Boolean(shop) && shop?.status === 'ACTIVE' && !shop?.allowDelivery && resolvedDelivery

  return (
    <div className="flex flex-col gap-6">
      {isSuspended ? (
        <div className="rounded-lg bg-error-soft p-4 text-micro font-bold text-error">
          Gian hàng của bạn đang tạm ngưng. Không thể chỉnh sửa thông tin cho tới khi Quản trị viên mở lại.
        </div>
      ) : null}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">
            {shop ? 'Hồ sơ gian hàng của tôi' : 'Khởi tạo gian hàng'}
          </h1>
          <p className="mt-1 text-micro text-secondary">
            Quản lý thông tin cửa hàng dụng cụ thể thao trên sàn DatSanVN.
          </p>
        </div>
        {shop ? (
          <div className="flex flex-wrap gap-2">
            <StatusBadge domain="shop" status={shop.status} />
            <Badge variant="shop">Hoa hồng sàn: {shop.commissionRate}%</Badge>
          </div>
        ) : null}
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          saveMutation.mutate()
        }}
        className="flex flex-col gap-4 rounded-lg bg-surface p-6"
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative h-20 w-20 overflow-hidden rounded-lg bg-surface-subtle">
            <Image
              src={resolvedLogo}
              alt="Logo Shop"
              fill
              unoptimized={resolvedLogo.startsWith('http')}
              className="object-cover"
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-surface-muted px-3 py-2 text-label font-bold text-primary hover:bg-surface-muted-hover">
            <Upload className="h-4 w-4" strokeWidth={1.75} />
            <span>{uploading ? 'Đang tải...' : 'Đổi logo gian hàng'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => void handleUploadLogo(e)}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Tên gian hàng"
            value={resolvedName}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Số điện thoại"
            value={resolvedPhone}
            onChange={(e) => setPhoneNumber(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Tỉnh / Thành phố"
            value={resolvedProvince}
            onChange={(e) => {
              const nextProv = e.target.value
              setProvince(nextProv)
              if (!shop && latitude === null && longitude === null) {
                const found = VIETNAM_PROVINCES.find((p) => p.name === nextProv)
                if (found) {
                  setLatitude(found.lat)
                  setLongitude(found.lng)
                }
              }
            }}
            options={VIETNAM_PROVINCES.map((p) => ({ value: p.name, label: p.name }))}
          />
          <Input
            label="Quận / Huyện"
            value={resolvedDistrict}
            onChange={(e) => setDistrict(e.target.value)}
            required
          />
        </div>

        <Input
          label="Địa chỉ chi tiết"
          value={resolvedAddress}
          onChange={(e) => setFullAddress(e.target.value)}
          required
        />

        <VenuePinPicker
          latitude={resolvedLat}
          longitude={resolvedLng}
          onChange={({ lat, lng }) => {
            setLatitude(lat)
            setLongitude(lng)
          }}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Giờ mở cửa"
            type="time"
            value={resolvedOpen}
            onChange={(e) => setOpenTime(e.target.value)}
            required
          />
          <Input
            label="Giờ đóng cửa"
            type="time"
            value={resolvedClose}
            onChange={(e) => setCloseTime(e.target.value)}
            required
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex cursor-pointer items-center gap-2 text-micro text-primary">
            <input
              type="checkbox"
              checked={resolvedDelivery}
              onChange={(e) => setAllowDelivery(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Hỗ trợ giao hàng tận nơi</span>
          </label>
          {willTriggerReapproval ? (
            <p className="text-micro font-bold text-shop">
              Lưu ý: Khi bật giao hàng tận nơi, gian hàng sẽ chuyển về trạng thái Chờ duyệt để Quản trị viên xác nhận lại.
            </p>
          ) : null}
        </div>

        <div>
          <Button
            type="submit"
            variant="shop"
            size="cta"
            disabled={saveMutation.isPending || isSuspended}
          >
            {saveMutation.isPending
              ? 'Đang lưu...'
              : shop
                ? 'Lưu thay đổi'
                : 'Khởi tạo gian hàng'}
          </Button>
        </div>
      </form>
    </div>
  )
}
