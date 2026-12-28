'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MapPin, Pencil, Plus, ShoppingBag, Upload, X } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatTimeShort, formatVnd } from '@/lib/format'
import { resolveVietnamProvinceName, VIETNAM_PROVINCES } from '@/lib/geo'
import { uploadMediaFile } from '@/lib/upload'
import { useToast } from '@/providers/toast-provider'
import { getMyShop } from '@/features/marketplace/services/shop.service'
import { SPORT_LABELS, SPORT_OPTIONS } from '../schemas/booking.schema'
import { createCourt, listVenueCourts, updateCourt } from '../services/court.service'
import { createVenue, listMyVenues, updateVenue } from '../services/venue.service'
import type {
  CourtItem,
  CourtPricingRule,
  SportType,
  TimeSlotCategory,
  VenueSummaryItem,
} from '@/types/booking'

const VenuePinPicker = dynamic(
  () => import('./venue-pin-picker').then((m) => m.VenuePinPicker),
  { ssr: false, loading: () => <Skeleton className="h-60 w-full" rounded="lg" /> },
)

export function PartnerVenuesView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [page, setPage] = useState(1)

  const [venueModalOpen, setVenueModalOpen] = useState(false)
  const [editingVenue, setEditingVenue] = useState<VenueSummaryItem | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [province, setProvince] = useState('TP. Hồ Chí Minh')
  const [district, setDistrict] = useState('')
  const [fullAddress, setFullAddress] = useState('')
  const [latitude, setLatitude] = useState(10.7769)
  const [longitude, setLongitude] = useState(106.7009)
  const [openTime, setOpenTime] = useState('06:00')
  const [closeTime, setCloseTime] = useState('22:00')
  const [amenitiesText, setAmenitiesText] = useState('Wifi, Bãi xe, Nước uống')
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [enableServiceCounter, setEnableServiceCounter] = useState(false)
  const [hasManualPin, setHasManualPin] = useState(false)
  const [uploading, setUploading] = useState(false)

  const [courtsVenue, setCourtsVenue] = useState<VenueSummaryItem | null>(null)
  const [editingCourt, setEditingCourt] = useState<CourtItem | null>(null)
  const [courtName, setCourtName] = useState('')
  const [courtSport, setCourtSport] = useState<SportType>('FOOTBALL')
  const [surfaceType, setSurfaceType] = useState('Cỏ nhân tạo')
  const [isIndoor, setIsIndoor] = useState(false)
  const [basePrice, setBasePrice] = useState('200000')
  const [pricingRules, setPricingRules] = useState<CourtPricingRule[]>([])

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', page],
    queryFn: () => listMyVenues({ page, limit: 10 }),
  })

  const myShopQuery = useQuery({
    queryKey: ['partner', 'shop', 'me'],
    queryFn: getMyShop,
    retry: false,
    staleTime: 60_000,
  })
  const hasPartnerShop = Boolean(myShopQuery.data)

  const courtsQuery = useQuery({
    queryKey: ['partner', 'venue-courts', courtsVenue?.id],
    queryFn: () => listVenueCourts(courtsVenue!.id, { includeInactive: true }),
    enabled: Boolean(courtsVenue),
  })

  const openCreateVenue = () => {
    setEditingVenue(null)
    setName('')
    setDescription('')
    setPhoneNumber('')
    setProvince('TP. Hồ Chí Minh')
    setDistrict('')
    setFullAddress('')
    setLatitude(10.7769)
    setLongitude(106.7009)
    setOpenTime('06:00')
    setCloseTime('22:00')
    setAmenitiesText('Wifi, Bãi xe, Nước uống')
    setImageUrls([])
    setEnableServiceCounter(false)
    setHasManualPin(false)
    setVenueModalOpen(true)
  }

  const isVenueLocked = (status: VenueSummaryItem['status']) =>
    status === 'SUSPENDED' || status === 'REJECTED'

  const openCourtsModal = (venue: VenueSummaryItem) => {
    setCourtsVenue(venue)
    setEditingCourt(null)
    setCourtName('')
    setSurfaceType('Cỏ nhân tạo')
    setBasePrice('200000')
    setIsIndoor(false)
    setPricingRules([])
  }

  const startEditCourt = (court: CourtItem) => {
    setEditingCourt(court)
    setCourtName(court.name)
    setCourtSport(court.sportType)
    setSurfaceType(court.surfaceType)
    setIsIndoor(court.isIndoor)
    setBasePrice(court.basePricePerHour)
    setPricingRules(Array.isArray(court.pricingRules) ? court.pricingRules : [])
  }

  const openEditVenue = (v: VenueSummaryItem) => {
    setEditingVenue(v)
    setName(v.name)
    setDescription(v.description)
    setPhoneNumber(v.phoneNumber)
    setProvince(
      resolveVietnamProvinceName(v.province) ?? VIETNAM_PROVINCES[0].name,
    )
    setDistrict(v.district)
    setFullAddress(v.fullAddress)
    setLatitude(Number(v.latitude) || 10.7769)
    setLongitude(Number(v.longitude) || 106.7009)
    setOpenTime(formatTimeShort(v.openTime) || '06:00')
    setCloseTime(formatTimeShort(v.closeTime) || '22:00')
    setAmenitiesText(v.amenities.join(', '))
    setImageUrls(v.imageUrls)
    setEnableServiceCounter(false)
    setVenueModalOpen(true)
  }

  const saveVenueMutation = useMutation({
    mutationFn: () => {
      const amenities = amenitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const payload = {
        name: name.trim(),
        description: description.trim(),
        phoneNumber: phoneNumber.trim(),
        province,
        district: district.trim(),
        fullAddress: fullAddress.trim(),
        latitude,
        longitude,
        openTime,
        closeTime,
        amenities,
        imageUrls,
        enableServiceCounter,
      }
      if (editingVenue) {
        return updateVenue(editingVenue.id, payload)
      }
      return createVenue(payload)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venues'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'shop'] })
      setVenueModalOpen(false)
      showToast(editingVenue ? 'Đã cập nhật cụm sân' : 'Đã tạo cụm sân mới', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể lưu cụm sân')
      showToast(msg, 'error')
    },
  })

  const saveCourtMutation = useMutation({
    mutationFn: () => {
      const payload = {
        sportType: courtSport,
        name: courtName.trim(),
        surfaceType: surfaceType.trim(),
        isIndoor,
        basePricePerHour: basePrice.trim(),
        pricingRules,
      }
      if (editingCourt) {
        return updateCourt(editingCourt.id, payload)
      }
      return createCourt({ venueId: courtsVenue!.id, ...payload })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['partner', 'venue-courts', courtsVenue?.id],
      })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venues'] })
      setEditingCourt(null)
      setCourtName('')
      setPricingRules([])
      showToast(
        editingCourt ? 'Đã cập nhật sân con' : 'Đã thêm sân con mới',
        'success',
      )
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể lưu thông tin sân con')
      showToast(msg, 'error')
    },
  })

  const toggleCourtStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: 'AVAILABLE' | 'MAINTENANCE' }) =>
      updateCourt(id, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venue-courts', courtsVenue?.id] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venues'] })
      showToast('Đã cập nhật trạng thái sân con', 'success')
    },
    onError: (err) => {
      const msg =
        getApiErrorMessage(err, 'Không thể cập nhật trạng thái sân con')
      showToast(msg, 'error')
    },
  })

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadMediaFile(file, 'venues')
      setImageUrls((prev) => [...prev, res.url])
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Tải ảnh thất bại')
      showToast(msg, 'error')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const venues = venuesQuery.data?.data ?? []
  const meta = venuesQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Quản lý cụm sân & Sân con</h1>
          <p className="mt-1 text-micro text-secondary">
            Tạo cụm sân, ghim tọa độ bản đồ, cấu hình sân con và bảng giá theo khung giờ.
          </p>
        </div>
        <Button
          variant="booking"
          onClick={openCreateVenue}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Tạo cụm sân mới
        </Button>
      </section>

      {venuesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : venuesQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách cụm sân"
          description={
            getApiErrorMessage(venuesQuery.error, 'Vui lòng thử lại sau.')
          }
          action={
            <Button variant="booking" onClick={() => void venuesQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : venues.length === 0 ? (
        <EmptyState
          title="Bạn chưa có cụm sân nào"
          description="Hãy tạo cụm sân đầu tiên để bắt đầu nhận lịch đặt sân."
          action={
            <Button variant="booking" onClick={openCreateVenue}>
              Tạo cụm sân
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {venues.map((venue) => (
            <div
              key={venue.id}
              className="flex flex-col justify-between gap-4 rounded-lg bg-surface p-5 lg:flex-row lg:items-center"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-body-bold font-bold text-primary">{venue.name}</h2>
                  <StatusBadge domain="venue" status={venue.status} />
                  <Badge variant="neutral">{venue._count?.courts ?? 0} sân con</Badge>
                </div>
                <p className="flex items-center gap-1.5 text-micro text-secondary">
                  <MapPin className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
                  <span>{venue.fullAddress}</span>
                </p>
                <p className="font-mono text-micro tabular-nums text-secondary">
                  Mở cửa: {formatTimeShort(venue.openTime)} - {formatTimeShort(venue.closeTime)} |{' '}
                  {venue.phoneNumber}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={isVenueLocked(venue.status)}
                  onClick={() => openEditVenue(venue)}
                  leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                >
                  Chỉnh sửa
                </Button>
                <Button variant="booking" onClick={() => openCourtsModal(venue)}>
                  Quản lý sân con
                </Button>
                <Link href={`/partner/venues/${venue.id}/products`}>
                  <Button
                    variant="shop"
                    leftIcon={<ShoppingBag className="h-4 w-4" strokeWidth={1.75} />}
                  >
                    Đồ tại sân
                  </Button>
                </Link>
              </div>
            </div>
          ))}

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </div>
      )}

      <Modal
        open={venueModalOpen}
        onClose={() => setVenueModalOpen(false)}
        title={editingVenue ? 'Cập nhật cụm sân' : 'Tạo cụm sân mới'}
        maxWidthClassName="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveVenueMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tên cụm sân"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label="Số điện thoại"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Tỉnh / Thành phố"
              value={province}
              onChange={(e) => {
                const nextProv = e.target.value
                setProvince(nextProv)
                if (!editingVenue && !hasManualPin) {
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
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              required
            />
          </div>

          <Input
            label="Địa chỉ chi tiết"
            value={fullAddress}
            onChange={(e) => setFullAddress(e.target.value)}
            required
          />

          <VenuePinPicker
            latitude={latitude}
            longitude={longitude}
            onChange={({ lat, lng, addressHint }) => {
              setHasManualPin(true)
              setLatitude(lat)
              setLongitude(lng)
              if (addressHint && !fullAddress) {
                setFullAddress(addressHint)
              }
            }}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Giờ mở cửa"
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              required
            />
            <Input
              label="Giờ đóng cửa"
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              required
            />
          </div>

          <Textarea
            label="Mô tả cụm sân"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />

          <Input
            label="Tiện ích (cách nhau bằng dấu phẩy)"
            value={amenitiesText}
            onChange={(e) => setAmenitiesText(e.target.value)}
          />

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-surface-muted px-3 py-2 text-label font-bold text-primary hover:bg-surface-muted-hover">
              <Upload className="h-4 w-4" strokeWidth={1.75} />
              <span>{uploading ? 'Đang tải...' : `Tải ảnh sân (${imageUrls.length})`}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={(e) => void handleUploadImage(e)}
              />
            </label>
          </div>

          {imageUrls.length > 0 ? (
            <div className="flex flex-wrap gap-3">
              {imageUrls.map((url, idx) => (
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
                    aria-label={`Xóa ảnh ${idx + 1}`}
                    onClick={() =>
                      setImageUrls((prev) => prev.filter((_, i) => i !== idx))
                    }
                    leftIcon={<X className="h-4 w-4" strokeWidth={1.75} />}
                    className="w-full"
                  >
                    Xóa
                  </Button>
                </div>
              ))}
            </div>
          ) : null}

          {!hasPartnerShop ? (
            <label className="flex cursor-pointer items-start gap-2 rounded-md bg-surface-subtle p-3 text-micro text-primary">
              <input
                type="checkbox"
                checked={enableServiceCounter}
                onChange={(e) => setEnableServiceCounter(e.target.checked)}
                className="mt-1 h-4 w-4"
              />
              <span>
                <strong>Mở sẵn quầy dịch vụ tại sân</strong>{' '}
                {editingVenue?.status === 'ACTIVE'
                  ? '(tự động khởi tạo cửa hàng nội bộ để bán nước uống và cho thuê vợt/bóng ngay lập tức).'
                  : '(tự động khởi tạo cửa hàng nội bộ để bán nước uống và cho thuê vợt/bóng ngay khi sân được duyệt).'}
              </span>
            </label>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setVenueModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="booking" disabled={saveVenueMutation.isPending}>
              {saveVenueMutation.isPending ? 'Đang lưu...' : 'Lưu cụm sân'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(courtsVenue)}
        onClose={() => setCourtsVenue(null)}
        title={`Sân con - ${courtsVenue?.name ?? ''}`}
        maxWidthClassName="max-w-3xl"
      >
        <div className="flex flex-col gap-5">
          {courtsQuery.isLoading ? (
            <Skeleton className="h-28 w-full" rounded="md" />
          ) : (courtsQuery.data ?? []).length === 0 ? (
            <p className="text-micro text-secondary">Chưa có sân con nào.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {(courtsQuery.data ?? []).map((court) => (
                <div
                  key={court.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-subtle p-3 text-micro"
                >
                  <div>
                    <p className="font-bold text-primary">
                      {court.name} ({SPORT_LABELS[court.sportType]})
                    </p>
                    <p className="text-secondary">
                      {court.surfaceType} | {court.isIndoor ? 'Trong nhà' : 'Ngoài trời'} |{' '}
                      {court.pricingRules.length} khung giá
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold tabular-nums text-booking">
                      {formatVnd(court.basePricePerHour)}/giờ
                    </span>
                    {courtsVenue && !isVenueLocked(courtsVenue.status) ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => startEditCourt(court)}
                        leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Sửa
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={
                        toggleCourtStatusMutation.isPending ||
                        Boolean(courtsVenue && isVenueLocked(courtsVenue.status))
                      }
                      onClick={() =>
                        toggleCourtStatusMutation.mutate({
                          id: court.id,
                          status:
                            court.status === 'AVAILABLE' ? 'MAINTENANCE' : 'AVAILABLE',
                        })
                      }
                    >
                      {court.status === 'AVAILABLE' ? 'Bảo trì' : 'Mở lại'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {courtsVenue && isVenueLocked(courtsVenue.status) ? (
            <div className="rounded-lg bg-error-soft p-4 text-micro font-bold text-error">
              Cụm sân đang ở trạng thái{' '}
              {courtsVenue.status === 'REJECTED' ? 'Từ chối' : 'Tạm ngưng'}. Không thể thêm hoặc sửa sân con cho tới khi Quản trị viên mở lại.
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                saveCourtMutation.mutate()
              }}
              className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4"
            >
            <p className="text-body-bold font-bold text-primary">
              {editingCourt ? `Sửa sân con: ${editingCourt.name}` : 'Thêm sân con mới'}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Tên sân con"
                value={courtName}
                onChange={(e) => setCourtName(e.target.value)}
                placeholder="Ví dụ: Sân 5A"
                required
              />
              <Select
                label="Bộ môn"
                value={courtSport}
                onChange={(e) => setCourtSport(e.target.value as SportType)}
                options={SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Mặt sân"
                value={surfaceType}
                onChange={(e) => setSurfaceType(e.target.value)}
                required
              />
              <Input
                label="Giá gốc / giờ (VND)"
                type="number"
                min={1000}
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                required
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-micro text-primary">
              <input
                type="checkbox"
                checked={isIndoor}
                onChange={(e) => setIsIndoor(e.target.checked)}
                className="h-4 w-4"
              />
              <span>Sân trong nhà (có mái che)</span>
            </label>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-label font-bold text-primary">Khung giá theo giờ</span>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setPricingRules((prev) => [
                      ...prev,
                      {
                        category: 'PEAK_HOUR',
                        startTime: '17:00',
                        endTime: '21:00',
                        pricePerHour: '300000',
                      },
                    ])
                  }
                >
                  + Thêm khung giờ
                </Button>
              </div>
              {pricingRules.map((rule, idx) => {
                const daysKey =
                  rule.dayOfWeek && rule.dayOfWeek.length === 2 &&
                  rule.dayOfWeek.includes(0) && rule.dayOfWeek.includes(6)
                    ? 'weekend'
                    : rule.dayOfWeek && rule.dayOfWeek.length === 5 &&
                        [1, 2, 3, 4, 5].every((d) => rule.dayOfWeek?.includes(d))
                      ? 'weekday'
                      : 'all'
                return (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-md bg-surface p-3 sm:grid-cols-2 lg:grid-cols-[1.1fr_1.1fr_0.9fr_0.9fr_1fr_auto] lg:items-end"
                >
                  <Select
                    label="Loại giờ"
                    value={rule.category}
                    onChange={(e) =>
                      setPricingRules((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? { ...r, category: e.target.value as TimeSlotCategory }
                            : r,
                        ),
                      )
                    }
                    options={[
                      { value: 'OFF_PEAK', label: 'Thấp điểm' },
                      { value: 'STANDARD', label: 'Tiêu chuẩn' },
                      { value: 'PEAK_HOUR', label: 'Cao điểm' },
                    ]}
                  />
                  <Select
                    label="Ngày áp dụng"
                    value={daysKey}
                    onChange={(e) => {
                      const val = e.target.value
                      const nextDays =
                        val === 'weekday'
                          ? [1, 2, 3, 4, 5]
                          : val === 'weekend'
                            ? [0, 6]
                            : undefined
                      setPricingRules((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, dayOfWeek: nextDays } : r,
                        ),
                      )
                    }}
                    options={[
                      { value: 'all', label: 'Cả tuần' },
                      { value: 'weekday', label: 'Thứ 2 - Thứ 6' },
                      { value: 'weekend', label: 'Cuối tuần (T7, CN)' },
                    ]}
                  />
                  <Input
                    label="Từ giờ"
                    type="time"
                    value={rule.startTime}
                    onChange={(e) =>
                      setPricingRules((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, startTime: e.target.value } : r,
                        ),
                      )
                    }
                    className="font-mono tabular-nums"
                  />
                  <Input
                    label="Đến giờ"
                    type="time"
                    value={rule.endTime}
                    onChange={(e) =>
                      setPricingRules((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, endTime: e.target.value } : r,
                        ),
                      )
                    }
                    className="font-mono tabular-nums"
                  />
                  <Input
                    label="Giá/giờ (VND)"
                    type="number"
                    min={1000}
                    value={rule.pricePerHour}
                    onChange={(e) =>
                      setPricingRules((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, pricePerHour: e.target.value } : r,
                        ),
                      )
                    }
                    className="font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label={`Xóa khung giờ ${idx + 1}`}
                    onClick={() =>
                      setPricingRules((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md bg-surface-muted text-secondary hover:bg-error-soft hover:text-error"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
                )
              })}
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {editingCourt ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditingCourt(null)
                    setCourtName('')
                    setPricingRules([])
                  }}
                >
                  Hủy sửa
                </Button>
              ) : null}
              <Button type="submit" variant="booking" disabled={saveCourtMutation.isPending}>
                {saveCourtMutation.isPending
                  ? 'Đang lưu...'
                  : editingCourt
                    ? 'Lưu thay đổi sân con'
                    : 'Thêm sân con'}
              </Button>
            </div>
          </form>
          )}
        </div>
      </Modal>
    </div>
  )
}
