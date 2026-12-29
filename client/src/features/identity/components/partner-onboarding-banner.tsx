'use client'

import Link from 'next/link'
import { ShieldCheck, Store } from 'lucide-react'
import { getButtonClassName } from '@/components/ui'
import { useMe } from '../hooks/use-auth'

export function PartnerOnboardingBanner() {
  const { data: me, isLoading } = useMe()

  if (isLoading || !me || me.role !== 'USER') {
    return null
  }

  return (
    <section className="grid grid-cols-1 items-center gap-6 rounded-lg bg-surface p-6 md:grid-cols-12 lg:p-8">
      <div className="flex flex-col gap-2 md:col-span-8">
        <div className="flex items-center gap-2 text-booking">
          <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
          <span className="text-label font-bold">
            Dành cho Chủ sân &amp; Cửa hàng thể thao
          </span>
        </div>
        <h2 className="text-h2 font-bold text-primary">
          Quản lý lịch sân chống trùng ca, check-in QR và bán đồ phụ trợ ngay trên DatSanVN
        </h2>
        <p className="text-body text-secondary">
          Đồng bộ lịch đặt sân theo thời gian thực, nhận thanh toán VietQR tự động và theo dõi
          doanh thu minh bạch.
        </p>
      </div>
      <div className="flex flex-wrap gap-3 md:col-span-4 md:justify-end">
        <Link
          href="/tai-khoan/dang-ky-doi-tac"
          className={getButtonClassName({ variant: 'booking', size: 'cta' })}
        >
          <Store className="h-4 w-4" strokeWidth={1.75} />
          <span>Đăng ký mở sân / Gian hàng</span>
        </Link>
      </div>
    </section>
  )
}
