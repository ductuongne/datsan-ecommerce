import { notFound } from 'next/navigation'
import { RESERVED_SHOP_SLUGS } from '@/features/marketplace/schemas/shop.schema'
import { CategoryProductsView } from '@/features/marketplace/components/category-products-view'

export default async function ShopCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  const { category } = await params
  if (RESERVED_SHOP_SLUGS.has(category)) {
    notFound()
  }
  return <CategoryProductsView categorySlug={category} />
}
