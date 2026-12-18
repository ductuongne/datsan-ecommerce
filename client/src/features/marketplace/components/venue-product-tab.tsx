'use client'

import { useQuery } from '@tanstack/react-query'
import { ShoppingBag } from 'lucide-react'
import { Badge, Skeleton } from '@/components/ui'
import { formatVnd } from '@/lib/format'
import { listVenueProducts } from '../services/venue-product.service'

export function VenueProductTab({ venueId }: { venueId: number }) {
  const query = useQuery({
    queryKey: ['marketplace', 'venue-products', venueId],
    queryFn: () => listVenueProducts(venueId),
  })

  if (query.isLoading) {
    return <Skeleton className="h-32 w-full" rounded="lg" />
  }

  const items = query.data ?? []
  if (items.length === 0) {
    return null
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
      <div className="flex items-center gap-2">
        <ShoppingBag className="h-5 w-5 text-shop" strokeWidth={1.75} />
        <h2 className="text-h2 font-bold text-primary">Nước uống & Dụng cụ thuê tại sân</h2>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((vp) => {
          const p = vp.product
          if (!p) return null
          return (
            <div
              key={vp.id}
              className="flex flex-col justify-between gap-2 rounded-lg bg-surface-subtle p-4"
            >
              <p className="text-body-bold font-bold text-primary">{p.name}</p>
              <div className="flex flex-wrap gap-2">
                {vp.venueStockQty > 0 ? (
                  <Badge variant="shop">
                    Mua: {formatVnd(vp.venueSalePrice || p.salePrice)}
                  </Badge>
                ) : null}
                {vp.rentalStockQty > 0 && vp.rentalPricePerSlot ? (
                  <Badge variant="success">
                    Thuê: {formatVnd(vp.rentalPricePerSlot)}/ca
                  </Badge>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
