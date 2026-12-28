'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
} from '@/components/ui'
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { listMyVenues } from '@/features/booking-o2o/services/venue.service'
import { listProducts } from '../services/product.service'
import { getMyShop } from '../services/shop.service'
import {
  assignVenueProduct,
  deleteVenueProduct,
  listVenueProducts,
  updateVenueProduct,
} from '../services/venue-product.service'
import type { VenueProductItem } from '@/types/shop'

export function PartnerVenueProductsView({ venueId }: { venueId: number }) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [assignOpen, setAssignOpen] = useState(false)
  const [editingVp, setEditingVp] = useState<VenueProductItem | null>(null)
  const [productId, setProductId] = useState('')
  const [venueStockQty, setVenueStockQty] = useState('0')
  const [rentalStockQty, setRentalStockQty] = useState('0')
  const [venueSalePrice, setVenueSalePrice] = useState('')
  const [rentalPricePerSlot, setRentalPricePerSlot] = useState('')
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null)

  const venueProductsQuery = useQuery({
    queryKey: ['partner', 'venue-products', venueId],
    queryFn: () => listVenueProducts(venueId, true),
  })

  const shopQuery = useQuery({
    queryKey: ['partner', 'shop', 'me'],
    queryFn: async () => {
      try {
        return await getMyShop()
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) return null
        throw err
      }
    },
    retry: false,
  })

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'status-check'],
    queryFn: () => listMyVenues({ limit: 100 }),
    staleTime: 60_000,
  })
  const currentVenue = (venuesQuery.data?.data ?? []).find((v) => v.id === venueId)
  const isShopSuspended = shopQuery.data?.status === 'SUSPENDED'
  const isVenueLocked =
    currentVenue?.status === 'SUSPENDED' || currentVenue?.status === 'REJECTED'
  const isLocked = isShopSuspended || isVenueLocked

  const shopProductsQuery = useQuery({
    queryKey: ['partner', 'shop-products', shopQuery.data?.id],
    queryFn: () => listProducts({ shopId: shopQuery.data!.id, includeAll: true, limit: 100 }),
    enabled: Boolean(shopQuery.data?.id) && assignOpen,
  })

  const selectedShopProduct = (shopProductsQuery.data?.data ?? []).find(
    (p) => String(p.id) === productId,
  )
  const activeBusinessType =
    editingVp?.product?.businessType ?? selectedShopProduct?.businessType
  const isSaleOnly = activeBusinessType === 'SALE_ONLY'
  const isRentalOnly = activeBusinessType === 'RENTAL_ONLY'

  const resetForm = () => {
    setEditingVp(null)
    setProductId('')
    setVenueStockQty('0')
    setRentalStockQty('0')
    setVenueSalePrice('')
    setRentalPricePerSlot('')
  }

  const assignMutation = useMutation({
    mutationFn: () =>
      assignVenueProduct({
        venueId,
        productId: Number(productId),
        venueStockQty: isRentalOnly ? 0 : Number(venueStockQty) || 0,
        rentalStockQty: isSaleOnly ? 0 : Number(rentalStockQty) || 0,
        venueSalePrice: isRentalOnly ? null : venueSalePrice.trim() || null,
        rentalPricePerSlot: isSaleOnly ? null : rentalPricePerSlot.trim() || null,
        isAvailable: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venue-products', venueId] })
      setAssignOpen(false)
      resetForm()
      showToast('Đã phân bổ sản phẩm về cụm sân', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể phân bổ sản phẩm')
      showToast(msg, 'error')
    },
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      updateVenueProduct(editingVp!.id, {
        venueStockQty: isRentalOnly ? 0 : Number(venueStockQty) || 0,
        rentalStockQty: isSaleOnly ? 0 : Number(rentalStockQty) || 0,
        venueSalePrice: isRentalOnly ? null : venueSalePrice.trim() || null,
        rentalPricePerSlot: isSaleOnly ? null : rentalPricePerSlot.trim() || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venue-products', venueId] })
      setAssignOpen(false)
      resetForm()
      showToast('Đã cập nhật cấu hình sản phẩm tại sân', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể cập nhật sản phẩm')
      showToast(msg, 'error')
    },
  })

  const openEditModal = (vp: VenueProductItem) => {
    setEditingVp(vp)
    setProductId(String(vp.productId))
    setVenueStockQty(String(vp.venueStockQty))
    setRentalStockQty(String(vp.rentalStockQty))
    setVenueSalePrice(vp.venueSalePrice ?? '')
    setRentalPricePerSlot(vp.rentalPricePerSlot ?? '')
    setAssignOpen(true)
  }

  const toggleAvailableMutation = useMutation({
    mutationFn: ({ id, isAvailable }: { id: number; isAvailable: boolean }) =>
      updateVenueProduct(id, { isAvailable }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venue-products', venueId] })
      showToast('Đã cập nhật trạng thái mở bán tại sân', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể cập nhật trạng thái'), 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteVenueProduct(id),
    onSuccess: () => {
      setDeleteTargetId(null)
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venue-products', venueId] })
      showToast('Đã gỡ sản phẩm khỏi sân', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể gỡ sản phẩm')
      showToast(msg, 'error')
    },
  })

  const items = venueProductsQuery.data ?? []

  if (!shopQuery.isLoading && !shopQuery.data) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <Link
            href="/partner/venues"
            className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            <span>Quay lại quản lý cụm sân</span>
          </Link>
        </div>
        <EmptyState
          title="Bạn chưa khởi tạo gian hàng"
          description="Hãy tạo gian hàng trước khi phân bổ nước uống hoặc dụng cụ cho thuê xuống cụm sân."
          action={
            <Link href="/partner/shop">
              <Button variant="shop">Tạo gian hàng</Button>
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/partner/venues"
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại quản lý cụm sân</span>
        </Link>
      </div>

      {isLocked ? (
        <div className="rounded-lg bg-error-soft p-4 text-micro font-bold text-error">
          {isVenueLocked
            ? `Cụm sân đang ở trạng thái ${currentVenue?.status === 'REJECTED' ? 'Từ chối' : 'Tạm ngưng'}. Không thể thêm, sửa hoặc gỡ sản phẩm tại sân cho tới khi Quản trị viên mở lại.`
            : 'Gian hàng của bạn đang bị tạm ngưng. Không thể thêm, sửa hoặc gỡ sản phẩm tại sân cho tới khi Quản trị viên mở lại.'}
        </div>
      ) : null}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Đồ bán & Cho thuê tại sân #{venueId}</h1>
          <p className="mt-1 text-micro text-secondary">
            Phân bổ sản phẩm từ Shop của bạn xuống quầy dịch vụ cụm sân.
          </p>
        </div>
        <Button
          variant="shop"
          disabled={isLocked}
          onClick={() => {
            resetForm()
            setAssignOpen(true)
          }}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Thêm sản phẩm vào sân
        </Button>
      </section>

      {venueProductsQuery.isLoading ? (
        <Skeleton className="h-48 w-full" rounded="lg" />
      ) : venueProductsQuery.isError ? (
        <EmptyState
          title="Không thể tải sản phẩm tại sân"
          description={getApiErrorMessage(venueProductsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="shop" onClick={() => void venueProductsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="Chưa có sản phẩm nào tại cụm sân này"
          description="Nhấn Thêm sản phẩm vào sân để phân bổ nước uống hoặc đồ cho thuê."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((vp) => (
            <div
              key={vp.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4"
            >
              <div>
                <p className="text-body-bold font-bold text-primary">
                  {vp.product?.name ?? `Sản phẩm #${vp.productId}`}
                </p>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Badge variant="shop">
                    Bán: {vp.venueStockQty} | {formatVnd(vp.venueSalePrice || vp.product?.salePrice || '0')}
                  </Badge>
                  <Badge variant="success">
                    Thuê: {vp.rentalStockQty} | {formatVnd(vp.rentalPricePerSlot || '0')}/ca
                  </Badge>
                  <Badge variant={vp.isAvailable ? 'success' : 'neutral'}>
                    {vp.isAvailable ? 'Đang mở' : 'Tạm ẩn'}
                  </Badge>
                  {vp.product?.status === 'HIDDEN' ? (
                    <Badge variant="error">Sản phẩm đang ẩn</Badge>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant={vp.isAvailable ? 'secondary' : 'booking'}
                  disabled={isLocked || toggleAvailableMutation.isPending}
                  onClick={() =>
                    toggleAvailableMutation.mutate({
                      id: vp.id,
                      isAvailable: !vp.isAvailable,
                    })
                  }
                >
                  {vp.isAvailable ? 'Tạm ẩn' : 'Mở bán'}
                </Button>
                <Button
                  variant="secondary"
                  disabled={isLocked}
                  onClick={() => openEditModal(vp)}
                  leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                >
                  Chỉnh sửa
                </Button>
                <Button
                  variant="danger"
                  disabled={isLocked}
                  onClick={() => setDeleteTargetId(vp.id)}
                  leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
                >
                  Gỡ khỏi sân
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={assignOpen}
        onClose={() => {
          setAssignOpen(false)
          resetForm()
        }}
        title={
          editingVp
            ? `Chỉnh sửa ${editingVp.product?.name ?? 'sản phẩm tại sân'}`
            : 'Phân bổ sản phẩm vào sân'
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (editingVp) {
              updateMutation.mutate()
            } else {
              assignMutation.mutate()
            }
          }}
          className="flex flex-col gap-4"
        >
          {!editingVp ? (
            <Select
              label="Chọn sản phẩm từ Shop"
              value={productId}
              onChange={(e) => {
                const nextId = e.target.value
                setProductId(nextId)
                const prod = (shopProductsQuery.data?.data ?? []).find(
                  (p) => String(p.id) === nextId,
                )
                if (prod?.businessType === 'SALE_ONLY') {
                  setRentalStockQty('0')
                  setRentalPricePerSlot('')
                } else if (prod?.businessType === 'RENTAL_ONLY') {
                  setVenueStockQty('0')
                  setVenueSalePrice('')
                }
              }}
              options={[
                { value: '', label: 'Chọn sản phẩm...' },
                ...(shopProductsQuery.data?.data ?? [])
                  .filter(
                    (p) =>
                      p.status !== 'HIDDEN' && !items.some((vp) => vp.productId === p.id),
                  )
                  .map((p) => ({
                    value: String(p.id),
                    label: p.name,
                  })),
              ]}
              required
            />
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tồn bán tại sân"
              type="number"
              min={0}
              value={venueStockQty}
              onChange={(e) => setVenueStockQty(e.target.value)}
              disabled={isRentalOnly}
            />
            <Input
              label="Giá bán tại sân (VND)"
              type="number"
              min={0}
              value={venueSalePrice}
              onChange={(e) => setVenueSalePrice(e.target.value)}
              placeholder="Để trống lấy giá gốc"
              disabled={isRentalOnly}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tồn cho thuê"
              type="number"
              min={0}
              value={rentalStockQty}
              onChange={(e) => setRentalStockQty(e.target.value)}
              disabled={isSaleOnly}
            />
            <Input
              label="Giá thuê / ca (VND)"
              type="number"
              min={0}
              value={rentalPricePerSlot}
              onChange={(e) => setRentalPricePerSlot(e.target.value)}
              disabled={isSaleOnly}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setAssignOpen(false)
                resetForm()
              }}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="shop"
              disabled={
                (!editingVp && !productId) ||
                assignMutation.isPending ||
                updateMutation.isPending
              }
            >
              {assignMutation.isPending || updateMutation.isPending
                ? 'Đang lưu...'
                : 'Xác nhận'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) deleteMutation.mutate(deleteTargetId)
        }}
        title="Gỡ sản phẩm khỏi sân"
        message="Sản phẩm sẽ không còn hiển thị tại quầy dịch vụ của cụm sân này."
        confirmText="Gỡ bỏ"
        confirmVariant="danger"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
