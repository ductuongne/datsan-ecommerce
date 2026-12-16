import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as chatService from './chat.service'
import type {
  GetMessagesQueryInput,
  ListChatsQueryInput,
  OpenChatBodyInput,
  SendMessageBodyInput,
} from './chat.schema'

export async function openChat(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await chatService.openOrGetChat(
    req.user.userId,
    req.body as OpenChatBodyInput,
  )
  return sendSuccess(res, data, 201)
}

export async function listChats(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await chatService.listChats(
    req.query as unknown as ListChatsQueryInput,
    { userId: req.user.userId, role: req.user.role },
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getUnreadSummary(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await chatService.getUnreadSummary({
    userId: req.user.userId,
    role: req.user.role,
  })
  return sendSuccess(res, data)
}

export async function getMessages(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await chatService.getMessages(
    Number(req.params.chatId),
    req.query as unknown as GetMessagesQueryInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function sendMessage(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await chatService.sendMessage(
    Number(req.params.chatId),
    req.body as SendMessageBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function markAsRead(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await chatService.markAsRead(
    Number(req.params.chatId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function closeConversation(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await chatService.closeConversation(
    Number(req.params.chatId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}
