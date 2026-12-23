import { BadRequestError } from '@/common/errors'

const MAX_PG_INT4 = 2_147_483_647

export function parsePositiveInt(value: unknown, fieldName = 'id'): number {
  const num = Number(value)
  if (!Number.isInteger(num) || num <= 0 || num > MAX_PG_INT4) {
    throw new BadRequestError(`${fieldName} phải là số nguyên dương hợp lệ`)
  }
  return num
}