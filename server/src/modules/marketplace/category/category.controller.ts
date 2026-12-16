import { Request, Response } from 'express'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as categoryService from './category.service'
import type {
  CreateCategoryBodyInput,
  GetCategoriesQueryInput,
  UpdateCategoryBodyInput,
} from './category.schema'

export async function list(req: Request, res: Response) {
  const data = await categoryService.listCategories(
    req.query as unknown as GetCategoriesQueryInput,
    req.user?.role,
  )
  return sendSuccess(res, data)
}

export async function getById(req: Request, res: Response) {
  const data = await categoryService.getCategoryById(
    Number(req.params.categoryId),
    req.user?.role,
  )
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  const data = await categoryService.createCategory(req.body as CreateCategoryBodyInput)
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  const data = await categoryService.updateCategory(
    Number(req.params.categoryId),
    req.body as UpdateCategoryBodyInput,
  )
  return sendSuccess(res, data)
}

export async function remove(req: Request, res: Response) {
  const result = await categoryService.deleteCategory(Number(req.params.categoryId))
  return sendSuccess(res, result)
}
