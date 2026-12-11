import { BadRequestError } from '@/common/errors'

export function parsePositiveInt(value: unknown, fieldName = 'id'): number {
  const num = Number(value)
  if (!Number.isInteger(num) || num <= 0) {
    throw new BadRequestError(`${fieldName} phải là số nguyên dương`)
  }
  return num
}