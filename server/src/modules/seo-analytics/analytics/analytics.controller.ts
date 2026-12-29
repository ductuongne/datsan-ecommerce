import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import { sendPaginated, sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as analyticsService from './analytics.service'
import type {
  DashboardFilterQueryInput,
  FunnelQueryInput,
  HeatmapQueryInput,
  RecentEventsQueryInput,
  RevenueBreakdownQueryInput,
  SafetyFilterQueryInput,
  TrackEventBodyInput,
  TrafficDailyQueryInput,
} from './analytics.schema'

export async function trackEvent(req: Request, res: Response) {
  const data = await analyticsService.trackEvent(
    req.body as TrackEventBodyInput,
    req,
    req.user?.userId,
  )
  return sendSuccess(res, data, 201)
}

export async function overview(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await analyticsService.getOverview(
    req.query as unknown as DashboardFilterQueryInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function revenueBreakdown(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await analyticsService.getRevenueBreakdown(
    req.query as unknown as RevenueBreakdownQueryInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function heatmap(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await analyticsService.getBookingHeatmap(
    req.query as unknown as HeatmapQueryInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function districts(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await analyticsService.getDistrictDensity(
    req.query as unknown as DashboardFilterQueryInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function funnel(req: Request, res: Response) {
  const data = await analyticsService.getConversionFunnel(
    req.query as unknown as FunnelQueryInput,
  )
  return sendSuccess(res, data)
}

export async function utmAttribution(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await analyticsService.getUtmAttribution(
    req.query as unknown as DashboardFilterQueryInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function operationalSafety(req: Request, res: Response) {
  const data = await analyticsService.getOperationalSafety(
    req.query as unknown as SafetyFilterQueryInput,
  )
  return sendSuccess(res, data)
}

export async function seoPerformance(req: Request, res: Response) {
  const data = await analyticsService.getSeoPerformance(
    req.query as unknown as SafetyFilterQueryInput,
  )
  return sendSuccess(res, data)
}

export async function trafficDaily(req: Request, res: Response) {
  const data = await analyticsService.getDailyTraffic(
    req.query as unknown as TrafficDailyQueryInput,
  )
  return sendSuccess(res, data)
}

export async function customers(req: Request, res: Response) {
  const data = await analyticsService.getCustomerAnalytics(
    req.query as unknown as SafetyFilterQueryInput,
  )
  return sendSuccess(res, data)
}

export async function recentEvents(req: Request, res: Response) {
  const result = await analyticsService.getRecentTrafficEvents(
    req.query as unknown as RecentEventsQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}
