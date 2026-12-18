import { ProductDetailView } from '@/features/marketplace/components/product-detail-view'

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  return <ProductDetailView slug={slug} />
}
