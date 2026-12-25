import type { Metadata } from 'next'
import { ShopBaseView } from '@/features/marketplace/components/shop-base-view'

export const metadata: Metadata = {
  title: 'Cửa hàng dụng cụ & thuê đồ thể thao',
}

export default function ShopPage() {
  return <ShopBaseView />
}
