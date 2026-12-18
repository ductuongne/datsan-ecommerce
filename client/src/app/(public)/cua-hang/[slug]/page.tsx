import { ShopStorefrontView } from '@/features/marketplace/components/shop-storefront-view'

export default async function ShopStorefrontPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  return <ShopStorefrontView slug={slug} />
}
