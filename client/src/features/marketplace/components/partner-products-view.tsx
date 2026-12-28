'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  MediaUploadButton,
  Modal,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '@/components/ui'
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useDebounce } from '@/hooks/use-debounce'
import { SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { useToast } from '@/providers/toast-provider'
import { BUSINESS_TYPE_LABELS } from '../schemas/shop.schema'
import { listCategories } from '../services/category.service'
import { createProduct, deleteProduct, listProducts, updateProduct } from '../services/product.service'
import { getMyShop } from '../services/shop.service'
import type { SportType } from '@/types/booking'
import type { ProductBusinessType, ProductItem, ProductStatus } from '@/types/shop'

export function PartnerProductsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [statusFilter, setStatusFilter] = useState<ProductStatus | ''>('')
  const [page, setPage] = useState(1)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ProductItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProductItem | null>(null)

  const [name, setName] = useState('')
  const [brandName, setBrandName] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [businessType, setBusinessType] = useState<ProductBusinessType>('BOTH')
  const [salePrice, setSalePrice] = useState('0')
  const [onlineStockQty, setOnlineStockQty] = useState('10')
  const [isSellOnline, setIsSellOnline] = useState(true)
  const [specs, setSpecs] = useState('')
  const [description, setDescription] = useState('')
  const [thumbnailUrl, setThumbnailUrl] = useState('/images/product-racket.png')
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [status, setStatus] = useState<ProductStatus>('ACTIVE')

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
  })

  const shop = shopQuery.data

  const categoriesQuery = useQuery({
    queryKey: ['marketplace', 'categories', 'flat'],
    queryFn: () => listCategories(),
    staleTime: 60_000,
  })

  const productsQuery = useQuery({
    queryKey: ['partner', 'products', shop?.id, debouncedSearch, statusFilter, page],
    queryFn: () =>
      listProducts({
        shopId: shop!.id,
        includeAll: true,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        page,
        limit: 12,
      }),
    enabled: Boolean(shop?.id),
  })

  const openCreate = () => {
    setEditing(null)
    setName('')
    setBrandName('')
    setCategoryId(String(categoriesQuery.data?.[0]?.id ?? ''))
    setSportType('')
    setBusinessType('BOTH')
    setSalePrice('250000')
    setOnlineStockQty('10')
    setIsSellOnline(true)
    setSpecs('')
    setDescription('')
    setThumbnailUrl('/images/product-racket.png')
    setImageUrls([])
    setStatus('ACTIVE')
    setModalOpen(true)
  }

  const openEdit = (p: ProductItem) => {
    setEditing(p)
    setName(p.name)
    setBrandName(p.brandName)
    setCategoryId(String(p.categoryId))
    setSportType(p.sportType ?? '')
    setBusinessType(p.businessType)
    setSalePrice(p.salePrice)
    setOnlineStockQty(String(p.onlineStockQty))
    setIsSellOnline(p.isSellOnline)
    setSpecs(p.specs ?? '')
    setDescription(p.description)
    setThumbnailUrl(p.thumbnailUrl)
    setImageUrls(p.imageUrls ?? [])
    setStatus(p.status)
    setModalOpen(true)
  }

  const resolvedCategoryId = categoryId || String(categoriesQuery.data?.[0]?.id ?? '')

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!resolvedCategoryId) {
        throw new Error('Vui lòng chọn danh mục sản phẩm')
      }
      const isRentalOnly = businessType === 'RENTAL_ONLY'
      const payload = {
        categoryId: Number(resolvedCategoryId),
        brandName: brandName.trim(),
        sportType: sportType || null,
        name: name.trim(),
        specs: specs.trim() || null,
        businessType,
        isSellOnline: isRentalOnly ? false : isSellOnline,
        salePrice: isRentalOnly ? '0' : salePrice.trim(),
        onlineStockQty: isRentalOnly ? 0 : Number(onlineStockQty) || 0,
        description: description.trim(),
        thumbnailUrl,
        imageUrls,
        status,
      }
      if (editing) {
        return updateProduct(editing.id, payload)
      }
      return createProduct(payload)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'products'] })
      setModalOpen(false)
      showToast(editing ? 'Đã cập nhật sản phẩm' : 'Đã tạo sản phẩm mới', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể lưu sản phẩm')
      showToast(msg, 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteProduct(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['partner', 'products'] })
      showToast('Đã xóa sản phẩm', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể xóa sản phẩm')
      showToast(msg, 'error')
    },
  })

  if (shopQuery.isLoading) {
    return <Skeleton className="h-64 w-full" rounded="lg" />
  }

  if (!shop) {
    return (
      <EmptyState
        title="Bạn chưa khởi tạo gian hàng"
        description="Vui lòng tạo gian hàng trước khi đăng bán sản phẩm."
        action={
          <Link href="/partner/shop">
            <Button variant="shop">Tạo gian hàng</Button>
          </Link>
        }
      />
    )
  }

  const products = productsQuery.data?.data ?? []
  const meta = productsQuery.data?.meta
  const isShopSuspended = shop.status === 'SUSPENDED'

  return (
    <div className="flex flex-col gap-6">
      {isShopSuspended ? (
        <div className="rounded-lg bg-error-soft p-4 text-micro font-bold text-error">
          Gian hàng của bạn đang tạm ngưng. Bạn không thể đăng sản phẩm mới cho tới khi được Quản trị viên mở lại.
        </div>
      ) : null}

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary md:text-h1">
              Quản lý sản phẩm ({shop.name})
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Đăng bán dụng cụ thể thao online hoặc phân bổ xuống từng cụm sân cho thuê.
            </p>
          </div>
          <Button
            variant="shop"
            disabled={isShopSuspended}
            onClick={openCreate}
            leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
          >
            Thêm sản phẩm
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-lg">
          <input
            type="text"
            aria-label="Tìm tên sản phẩm hoặc thương hiệu"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm tên sản phẩm, thương hiệu..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />
          <select
            aria-label="Lọc trạng thái sản phẩm"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ProductStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang bán (ACTIVE)</option>
            <option value="OUT_OF_STOCK">Hết hàng (OUT_OF_STOCK)</option>
            <option value="HIDDEN">Đang ẩn (HIDDEN)</option>
          </select>
        </div>
      </section>

      {productsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : productsQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách sản phẩm"
          description={getApiErrorMessage(productsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="shop" onClick={() => void productsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          title="Chưa có sản phẩm nào"
          description="Hãy thêm sản phẩm đầu tiên cho gian hàng của bạn."
          action={
            <Button variant="shop" disabled={isShopSuspended} onClick={openCreate}>
              Thêm sản phẩm
            </Button>
          }
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Sản phẩm</TableHeaderCell>
                <TableHeaderCell>Loại hình</TableHeaderCell>
                <TableHeaderCell>Giá bán</TableHeaderCell>
                <TableHeaderCell>Tồn kho</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <p className="font-bold text-primary">{p.name}</p>
                    <p className="text-micro text-secondary">{p.brandName}</p>
                  </TableCell>
                  <TableCell>{BUSINESS_TYPE_LABELS[p.businessType]}</TableCell>
                  <TableCell className="font-mono font-bold tabular-nums text-shop">
                    {formatVnd(p.salePrice)}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">{p.onlineStockQty}</TableCell>
                  <TableCell>
                    <StatusBadge domain="product" status={p.status} />
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        disabled={isShopSuspended}
                        onClick={() => openEdit(p)}
                        leftIcon={<Pencil className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Sửa
                      </Button>
                      <Button
                        variant="danger"
                        disabled={isShopSuspended}
                        onClick={() => setDeleteTarget(p)}
                        leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Xóa
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </section>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm mới'}
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Tên sản phẩm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Thương hiệu"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              required
            />
            <Select
              label="Danh mục"
              value={categoryId || String(categoriesQuery.data?.[0]?.id ?? '')}
              onChange={(e) => setCategoryId(e.target.value)}
              options={(categoriesQuery.data ?? []).map((c) => ({
                value: String(c.id),
                label: c.name,
              }))}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label="Bộ môn"
              value={sportType}
              onChange={(e) => setSportType(e.target.value as SportType | '')}
              options={[
                { value: '', label: 'Chung' },
                ...SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
              ]}
            />
            <Select
              label="Loại hình"
              value={businessType}
              onChange={(e) => {
                const next = e.target.value as ProductBusinessType
                setBusinessType(next)
                if (next === 'RENTAL_ONLY') {
                  setOnlineStockQty('0')
                  setSalePrice('0')
                }
              }}
              options={[
                { value: 'BOTH', label: 'Bán & Cho thuê' },
                { value: 'SALE_ONLY', label: 'Chỉ bán' },
                { value: 'RENTAL_ONLY', label: 'Chỉ cho thuê' },
              ]}
            />
            <Select
              label="Trạng thái"
              value={status}
              onChange={(e) => setStatus(e.target.value as ProductStatus)}
              options={[
                { value: 'ACTIVE', label: 'Đang bán' },
                { value: 'OUT_OF_STOCK', label: 'Hết hàng' },
                { value: 'HIDDEN', label: 'Ẩn' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Giá bán (VND)"
              type="number"
              min={0}
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              disabled={businessType === 'RENTAL_ONLY'}
              required
            />
            <Input
              label="Tồn kho online"
              type="number"
              min={0}
              value={onlineStockQty}
              onChange={(e) => setOnlineStockQty(e.target.value)}
              disabled={businessType === 'RENTAL_ONLY'}
              required
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-micro text-primary">
            <input
              type="checkbox"
              checked={businessType === 'RENTAL_ONLY' ? false : isSellOnline}
              disabled={businessType === 'RENTAL_ONLY'}
              onChange={(e) => setIsSellOnline(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Mở bán trực tuyến giao tận nơi</span>
          </label>

          <Input
            label="Quy cách / Thông số"
            value={specs}
            onChange={(e) => setSpecs(e.target.value)}
            placeholder="Ví dụ: 4U G5, Carbon"
          />

          <Textarea
            label="Mô tả sản phẩm"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md bg-surface-subtle">
                <Image
                  src={thumbnailUrl || '/images/product-racket.png'}
                  alt="Ảnh đại diện sản phẩm"
                  fill
                  unoptimized={(thumbnailUrl || '').startsWith('http')}
                  className="object-cover"
                />
              </div>
              <MediaUploadButton
                folder="products"
                label="Tải ảnh đại diện sản phẩm"
                onUploaded={setThumbnailUrl}
              />
              <MediaUploadButton
                folder="products"
                label={`Thêm ảnh thư viện (${imageUrls.length})`}
                onUploaded={(url) => setImageUrls((prev) => [...prev, url])}
              />
            </div>

            {imageUrls.length > 0 ? (
              <div className="flex flex-wrap gap-3">
                {imageUrls.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="flex flex-col gap-1.5 rounded-lg bg-surface-subtle p-2"
                  >
                    <div className="relative h-20 w-20 overflow-hidden rounded-md bg-surface-muted">
                      <Image
                        src={url}
                        alt={`Ảnh phụ ${idx + 1}`}
                        fill
                        unoptimized={url.startsWith('http')}
                        sizes="80px"
                        className="object-cover"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      aria-label={`Xóa ảnh phụ ${idx + 1}`}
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
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="shop" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu sản phẩm'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
        title="Xác nhận xóa sản phẩm"
        message={`Bạn có chắc muốn xóa sản phẩm "${deleteTarget?.name ?? ''}"?`}
        confirmText="Xóa"
        confirmVariant="danger"
        isSubmitting={deleteMutation.isPending}
      />
    </div>
  )
}
