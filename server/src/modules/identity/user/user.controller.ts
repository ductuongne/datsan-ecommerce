import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as userService from './user.service'
import type {
  AddressIdParam,
  CreateAddressInput,
  ListUsersQuery,
  UpdateAddressInput,
  UpdatePrivacyPreferencesInput,
  UpdateProfileInput,
  UpdateUserRoleInput,
  UpdateUserStatusInput,
  UserIdParam,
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

export async function updateMyPrivacyPreferences(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const user = await userService.updateMyPrivacyPreferences(
    req.user.userId,
    req.body as UpdatePrivacyPreferencesInput,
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

export async function listUsers(req: Request, res: Response) {
  const result = await userService.listUsers(
    req.query as unknown as ListUsersQuery,
  )
  return sendPaginated(res, result.items, {
    page: result.page,
    limit: result.limit,
    totalItems: result.totalItems,
  })
}

export async function updateUserRole(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const { id } = req.params as unknown as UserIdParam
  const user = await userService.updateUserRole(
    req.user.userId,
    id,
    req.body as UpdateUserRoleInput,
    req,
  )
  return sendSuccess(res, user)
}

export async function updateUserStatus(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const { id } = req.params as unknown as UserIdParam
  const user = await userService.updateUserStatus(
    req.user.userId,
    id,
    req.body as UpdateUserStatusInput,
    req,
  )
  return sendSuccess(res, user)
}

export async function unlockUser(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const { id } = req.params as unknown as UserIdParam
  const user = await userService.unlockUser(req.user.userId, id, req)
  return sendSuccess(res, user)
}
