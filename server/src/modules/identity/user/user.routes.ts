import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as userController from './user.controller'
import {
  addressIdParamSchema,
  createAddressSchema,
  listUsersQuerySchema,
  updateAddressSchema,
  updatePrivacyPreferencesSchema,
  updateProfileSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdParamSchema,
} from './user.schema'

export const userRouter = Router()

userRouter.get('/me', generalApiLimiter, requireAuth, userController.getMe)

userRouter.patch(
  '/me',
  generalApiLimiter,
  requireAuth,
  validateRequest({ body: updateProfileSchema }),
  userController.updateMe,
)

userRouter.patch(
  '/me/privacy',
  generalApiLimiter,
  requireAuth,
  validateRequest({ body: updatePrivacyPreferencesSchema }),
  userController.updateMyPrivacyPreferences,
)

userRouter.get(
  '/me/addresses',
  generalApiLimiter,
  requireAuth,
  userController.getMyAddresses,
)

userRouter.post(
  '/me/addresses',
  generalApiLimiter,
  requireAuth,
  validateRequest({ body: createAddressSchema }),
  userController.addAddress,
)

userRouter.patch(
  '/me/addresses/:addressId',
  generalApiLimiter,
  requireAuth,
  validateRequest({ params: addressIdParamSchema, body: updateAddressSchema }),
  userController.updateAddress,
)

userRouter.patch(
  '/me/addresses/:addressId/default',
  generalApiLimiter,
  requireAuth,
  validateRequest({ params: addressIdParamSchema }),
  userController.setDefaultAddress,
)

userRouter.delete(
  '/me/addresses/:addressId',
  generalApiLimiter,
  requireAuth,
  validateRequest({ params: addressIdParamSchema }),
  userController.deleteAddress,
)

userRouter.get(
  '/',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: listUsersQuerySchema }),
  userController.listUsers,
)

userRouter.patch(
  '/:id/role',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ params: userIdParamSchema, body: updateUserRoleSchema }),
  userController.updateUserRole,
)

userRouter.patch(
  '/:id/status',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ params: userIdParamSchema, body: updateUserStatusSchema }),
  userController.updateUserStatus,
)

userRouter.post(
  '/:id/unlock',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ params: userIdParamSchema }),
  userController.unlockUser,
)
