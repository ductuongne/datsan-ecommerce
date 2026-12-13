export interface PaginationMeta {
  page: number
  limit: number
  totalItems: number
  totalPages: number
}

export interface ApiSuccessResponse<T> {
  data: T
  meta?: PaginationMeta
}

export interface ApiErrorDetail {
  code: string
  message: string
  details?: Record<string, string[] | undefined>
}

export interface ApiErrorResponse {
  error: ApiErrorDetail
}
