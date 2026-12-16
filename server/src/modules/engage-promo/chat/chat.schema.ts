import { z } from 'zod'
import { ChatStatus, ChatType } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'

export const chatIdParamsSchema = z.object({
  chatId: z.coerce.number().int().positive('chatId phải là số nguyên dương'),
})

export const openChatBodySchema = z
  .object({
    chatType: z.enum(ChatType),
    venueId: z.coerce.number().int().positive().nullable().optional(),
    shopId: z.coerce.number().int().positive().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.chatType === ChatType.VENUE_SUPPORT) {
      if (!data.venueId) {
        ctx.addIssue({
          code: 'custom',
          path: ['venueId'],
          message: 'Chat hỗ trợ cụm sân (VENUE_SUPPORT) bắt buộc phải có venueId',
        })
      }
      if (data.shopId) {
        ctx.addIssue({
          code: 'custom',
          path: ['shopId'],
          message: 'Chat hỗ trợ cụm sân không được truyền shopId',
        })
      }
    }

    if (data.chatType === ChatType.SHOP_SUPPORT) {
      if (!data.shopId) {
        ctx.addIssue({
          code: 'custom',
          path: ['shopId'],
          message: 'Chat hỗ trợ cửa hàng (SHOP_SUPPORT) bắt buộc phải có shopId',
        })
      }
      if (data.venueId) {
        ctx.addIssue({
          code: 'custom',
          path: ['venueId'],
          message: 'Chat hỗ trợ cửa hàng không được truyền venueId',
        })
      }
    }

    if (data.chatType === ChatType.AI_ASSISTANT) {
      if (data.venueId || data.shopId) {
        ctx.addIssue({
          code: 'custom',
          path: ['chatType'],
          message: 'Chat trợ lý AI (AI_ASSISTANT) không gắn venueId hoặc shopId',
        })
      }
    }
  })

export const listChatsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  scope: z.enum(['customer', 'venue', 'shop', 'all']).optional().default('customer'),
  venueId: z.coerce.number().int().positive().optional(),
  chatType: z.enum(ChatType).optional(),
  status: z.enum(ChatStatus).optional(),
})

export const getMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z
    .string()
    .trim()
    .regex(/^\d+$/, 'cursor phải là số nguyên dương')
    .transform((val) => BigInt(val))
    .refine((val) => val > 0n, 'cursor phải lớn hơn 0')
    .optional(),
})

export const sendMessageBodySchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Nội dung tin nhắn không được để trống')
    .max(5000, 'Nội dung tin nhắn tối đa 5000 ký tự'),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export type ChatIdParamsInput = z.infer<typeof chatIdParamsSchema>
export type OpenChatBodyInput = z.infer<typeof openChatBodySchema>
export type ListChatsQueryInput = z.infer<typeof listChatsQuerySchema>
export type GetMessagesQueryInput = z.infer<typeof getMessagesQuerySchema>
export type SendMessageBodyInput = z.infer<typeof sendMessageBodySchema>
