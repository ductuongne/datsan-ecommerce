import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as userService from './user.service'
import type {
  AddressIdParam,
  CreateAddressInput,
  UpdateAddressInput,
  UpdateProfileInput,
} from './user.schema'

export async function getMe(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const user = await userService.getMyProfile(req.user.userId)
  return sendSuccess(res, user)
}

export async function updateMe(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const user = await userService.updateMyProfile(
    req.user.userId,
    req.body as UpdateProfileInput,
  )
  return sendSuccess(res, user)
}

export async function getMyAddresses(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const addresses = await userService.getMyAddresses(req.user.userId)
  return sendSuccess(res, addresses)
}

export async function addAddress(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const addresses = await userService.addAddress(
    req.user.userId,
    req.body as CreateAddressInput,
  )
  return sendSuccess(res, addresses, 201)
}

export async function updateAddress(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const { addressId } = req.params as unknown as AddressIdParam
  const addresses = await userService.updateAddress(
    req.user.userId,
    addressId,
    req.body as UpdateAddressInput,
  )
  return sendSuccess(res, addresses)
}

export async function setDefaultAddress(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const { addressId } = req.params as unknown as AddressIdParam
  const addresses = await userService.setDefaultAddress(req.user.userId, addressId)
  return sendSuccess(res, addresses)
}

export async function deleteAddress(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const { addressId } = req.params as unknown as AddressIdParam
  const addresses = await userService.deleteAddress(req.user.userId, addressId)
  return sendSuccess(res, addresses)
}
