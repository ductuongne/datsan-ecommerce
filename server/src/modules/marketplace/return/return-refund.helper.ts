export function calculateReturnRefundAmount(params: {
  itemsSubTotal: bigint
  voucherDiscount: bigint
  grossReturn: bigint
  alreadyReturnedGross: bigint
  alreadyRefunded: bigint
}): bigint {
  if (params.itemsSubTotal <= 0n || params.grossReturn <= 0n) {
    return 0n
  }

  const maxOrderRefundable =
    params.itemsSubTotal > params.voucherDiscount
      ? params.itemsSubTotal - params.voucherDiscount
      : 0n
  const remainingCap =
    maxOrderRefundable > params.alreadyRefunded
      ? maxOrderRefundable - params.alreadyRefunded
      : 0n

  if (remainingCap <= 0n) {
    return 0n
  }

  if (params.alreadyReturnedGross + params.grossReturn >= params.itemsSubTotal) {
    return remainingCap
  }

  const allocatedVoucher =
    params.voucherDiscount > 0n
      ? (params.voucherDiscount * params.grossReturn + params.itemsSubTotal - 1n) /
        params.itemsSubTotal
      : 0n

  const rawRefund =
    params.grossReturn > allocatedVoucher ? params.grossReturn - allocatedVoucher : 0n

  return rawRefund > remainingCap ? remainingCap : rawRefund
}
