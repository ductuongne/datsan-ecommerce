import { Prisma } from '@/generated/prisma/client'

export interface RecordReferralOnRegisterParams {
  referralCode: string
  referredUserId: number
}

export async function recordReferralOnRegister(
  tx: Prisma.TransactionClient,
  params: RecordReferralOnRegisterParams,
): Promise<void> {
  const code = params.referralCode.trim()
  if (!code) {
    return
  }

  const referralLink = await tx.referralLink.findUnique({
    where: { code },
    select: { id: true, userId: true },
  })

  if (!referralLink || referralLink.userId === params.referredUserId) {
    return
  }
}
