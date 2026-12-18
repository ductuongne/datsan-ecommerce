'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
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
import { ApiClientError } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { listProducts } from '../services/product.service'
import { getMyShop } from '../services/shop.service'
import {
  assignVenueProduct,
  deleteVenueProduct,
  listVenueProducts,
} from '../services/venue-product.service'

export function PartnerVenueProductsView({ venueId }: { venueId: number }) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [assignOpen, setAssignOpen] = useState(false)
  const [productId, setProductId] = useState('')
  const [venueStockQty, setVenueStockQty] = useState('10')
  const [rentalStockQty, setRentalStockQty] = useState('5')
  const [venueSalePrice, setVenueSalePrice] = useState('')
  const [rentalPricePerSlot, setRentalPricePerSlot] = useState('')
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null)

  const venueProductsQuery = useQuery({
    queryKey: ['partner', 'venue-products', venueId],
    queryFn: () => listVenueProducts(venueId, true),
  })

  const shopQuery = useQuery({
    queryKey: ['partner', 'shop', 'me'],
    queryFn: getMyShop,
    retry: false,
  })

  const shopProductsQuery = useQuery({
    queryKey: ['partner', 'shop-products', shopQuery.data?.id],
    queryFn: () => listProducts({ shopId: shopQuery.data!.id, includeAll: true, limit: 50 }),
    enabled: Boolean(shopQuery.data?.id) && assignOpen,
  })

  const assignMutation = useMutation({
    mutationFn: () =>
      assignVenueProduct({
        venueId,
        productId: Number(productId),
        venueStockQty: Number(venueStockQty) || 0,
        rentalStockQty: Number(rentalStockQty) || 0,
        venueSalePrice: venueSalePrice.trim() || null,
        rentalPricePerSlot: rentalPricePerSlot.trim() || null,
        isAvailable: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'venue-products', venueId] })
      setAssignOpen(false)
      showToast('Đã phân bổ sản phẩm về cụm sân', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể phân bổ sản phẩm'
      showToast(msg, 'error')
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
      const msg = err instanceof ApiClientError ? err.message : 'Không thể gỡ sản phẩm'
      showToast(msg, 'error')
    },
  })

  const items = venueProductsQuery.data ?? []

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

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Đồ bán & Cho thuê tại sân #{venueId}</h1>
          <p className="mt-1 text-micro text-secondary">
            Phân bổ sản phẩm từ Shop của bạn xuống quầy dịch vụ cụm sân.
          </p>
        </div>
        <Button
          variant="shop"
          onClick={() => setAssignOpen(true)}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Thêm sản phẩm vào sân
        </Button>
      </section>

      {venueProductsQuery.isLoading ? (
        <Skeleton className="h-48 w-full" rounded="lg" />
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
                </div>
              </div>

              <Button
                variant="danger"
                onClick={() => setDeleteTargetId(vp.id)}
                leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
              >
                Gỡ khỏi sân
              </Button>
            </div>
          ))}
        </div>
      )}

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Phân bổ sản phẩm vào sân">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            assignMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Select
            label="Chọn sản phẩm từ Shop"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            options={[
              { value: '', label: 'Chọn sản phẩm...' },
              ...(shopProductsQuery.data?.data ?? []).map((p) => ({
                value: String(p.id),
                label: p.name,
              })),
            ]}
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tồn bán tại sân"
              type="number"
              value={venueStockQty}
              onChange={(e) => setVenueStockQty(e.target.value)}
            />
            <Input
              label="Giá bán tại sân (VND)"
              type="number"
              value={venueSalePrice}
              onChange={(e) => setVenueSalePrice(e.target.value)}
              placeholder="Để trống lấy giá gốc"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tồn cho thuê"
              type="number"
              value={rentalStockQty}
              onChange={(e) => setRentalStockQty(e.target.value)}
            />
            <Input
              label="Giá thuê / ca (VND)"
              type="number"
              value={rentalPricePerSlot}
              onChange={(e) => setRentalPricePerSlot(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAssignOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="shop" disabled={!productId || assignMutation.isPending}>
              {assignMutation.isPending ? 'Đang lưu...' : 'Xác nhận'}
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
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
