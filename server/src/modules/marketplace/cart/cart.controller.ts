import { Request, Response } from 'express'
import { BadRequestError, UnauthorizedError } from '@/common/errors'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as cartService from './cart.service'
import type {
  AddCartItemBodyInput,
  CartItemKeyInput,
  UpdateCartItemBodyInput,
} from './cart.schema'

function extractOwner(req: Request): cartService.CartOwnerContext {
  const rawSession = req.headers['x-session-id']
  let sessionId: string | undefined
  if (typeof rawSession === 'string' && rawSession.trim().length > 0) {
    const trimmed = rawSession.trim()
    if (trimmed.length > 120) {
      throw new BadRequestError('Header x-session-id tối đa 120 ký tự')
    }
    sessionId = trimmed
  }

  return {
    userId: req.user?.userId,
    sessionId,
  }
}

export async function getCart(req: Request, res: Response) {
  const data = await cartService.getCart(extractOwner(req))
  return sendSuccess(res, data)
}

export async function addItem(req: Request, res: Response) {
  const data = await cartService.addCartItem(
    extractOwner(req),
    req.body as AddCartItemBodyInput,
  )
  return sendSuccess(res, data, 201)
}

export async function updateItem(req: Request, res: Response) {
  const data = await cartService.updateCartItem(
    extractOwner(req),
    req.body as UpdateCartItemBodyInput,
  )
  return sendSuccess(res, data)
}

export async function removeItem(req: Request, res: Response) {
  const data = await cartService.removeCartItem(
    extractOwner(req),
    req.body as CartItemKeyInput,
  )
  return sendSuccess(res, data)
}

export async function clearCart(req: Request, res: Response) {
  const data = await cartService.clearCart(extractOwner(req))
  return sendSuccess(res, data)
}

export async function mergeCart(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const owner = extractOwner(req)
  const data = await cartService.mergeGuestCart(req.user.userId, owner.sessionId)
  return sendSuccess(res, data)
}
