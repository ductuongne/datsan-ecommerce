import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as seoArticleService from './seo-article.service'
import type {
  CreateArticleBodyInput,
  ListArticlesQueryInput,
  SeoLandingQueryInput,
  UpdateArticleBodyInput,
  UpdateArticleStatusBodyInput,
} from './seo-article.schema'

export async function list(req: Request, res: Response) {
  const result = await seoArticleService.listArticles(
    req.query as unknown as ListArticlesQueryInput,
    req.user?.role,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function sitemap(_req: Request, res: Response) {
  const data = await seoArticleService.getSitemapArticles()
  return sendSuccess(res, data)
}

export async function sitemapFull(_req: Request, res: Response) {
  const data = await seoArticleService.getFullSitemap()
  return sendSuccess(res, data)
}

export async function landing(req: Request, res: Response) {
  const data = await seoArticleService.getDistrictSportLanding(
    req.query as unknown as SeoLandingQueryInput,
  )
  return sendSuccess(res, data)
}

export async function getBySlug(req: Request, res: Response) {
  const data = await seoArticleService.getArticleBySlug(
    String(req.params.slug),
    req.user?.role,
  )
  return sendSuccess(res, data)
}

export async function recordView(req: Request, res: Response) {
  const sessionHeader = req.headers['x-session-id']
  const sessionKey =
    typeof sessionHeader === 'string' && sessionHeader.trim().length > 0
      ? sessionHeader.trim()
      : req.ip
  const data = await seoArticleService.recordArticleViewBySlug(
    String(req.params.slug),
    sessionKey,
    req.user?.role,
  )
  return sendSuccess(res, data)
}

export async function getById(req: Request, res: Response) {
  const data = await seoArticleService.getArticleById(
    Number(req.params.articleId),
    req.user?.role,
  )
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await seoArticleService.createArticle(
    req.user.userId,
    req.body as CreateArticleBodyInput,
  )
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  const data = await seoArticleService.updateArticle(
    Number(req.params.articleId),
    req.body as UpdateArticleBodyInput,
  )
  return sendSuccess(res, data)
}

export async function updateStatus(req: Request, res: Response) {
  const body = req.body as UpdateArticleStatusBodyInput
  const data = await seoArticleService.updateArticleStatus(
    Number(req.params.articleId),
    body.status,
  )
  return sendSuccess(res, data)
}

export async function remove(req: Request, res: Response) {
  const result = await seoArticleService.deleteArticle(Number(req.params.articleId))
  return sendSuccess(res, result)
}
