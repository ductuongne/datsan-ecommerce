import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as productService from './product.service'
import type {
  CreateProductBodyInput,
  ListProductsQueryInput,
  UpdateProductBodyInput,
} from './product.schema'

export async function list(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const result = await productService.listProducts(
    req.query as unknown as ListProductsQueryInput,
    actor,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getBySlug(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const data = await productService.getProductBySlug(String(req.params.slug), actor)
  return sendSuccess(res, data)
}

export async function getById(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const data = await productService.getProductById(Number(req.params.productId), actor)
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await productService.createProduct(req.body as CreateProductBodyInput, {
    userId: req.user.userId,
    role: req.user.role,
  })
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await productService.updateProduct(
    Number(req.params.productId),
    req.body as UpdateProductBodyInput,
    { userId: req.user.userId, role: req.user.role },
  )
  return sendSuccess(res, data)
}

export async function remove(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await productService.deleteProduct(
    Number(req.params.productId),
    { userId: req.user.userId, role: req.user.role },
  )
  return sendSuccess(res, result)
}
