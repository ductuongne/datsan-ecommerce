import { UserOrderDetailView } from '@/features/marketplace/components/user-order-detail-view'

export default async function UserOrderDetailPage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  return <UserOrderDetailView code={code} />
}
