import { describe, expect, it, vi, beforeEach } from 'vitest'
import { UserRole } from '@/generated/prisma/client'
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors'
import * as categoryRepo from './category.repo'
import * as categoryService from './category.service'

vi.mock('./category.repo', () => ({
  findCategories: vi.fn(),
  findCategoryById: vi.fn(),
  findCategoryBySlug: vi.fn(),
  findCategoryParentChain: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
}))

const mockCategory = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  parentId: null,
  name: 'Vợt Cầu Lông',
  slug: 'vot-cau-long',
  iconUrl: null,
  isVisible: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  parent: null,
  _count: { products: 0, children: 0 },
  children: [],
  ...overrides,
})

describe('category.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('listCategories', () => {
    it('filters only visible categories for non-admin even when includeHidden is true', async () => {
      vi.mocked(categoryRepo.findCategories).mockResolvedValue([])

      await categoryService.listCategories({ includeHidden: true, rootOnly: true }, UserRole.USER)

      expect(categoryRepo.findCategories).toHaveBeenCalledWith({
        parentId: null,
        onlyVisible: true,
        search: undefined,
      })
    })

    it('allows ADMIN to include hidden categories', async () => {
      vi.mocked(categoryRepo.findCategories).mockResolvedValue([])

      await categoryService.listCategories({ includeHidden: true }, UserRole.ADMIN)

      expect(categoryRepo.findCategories).toHaveBeenCalledWith({
        parentId: undefined,
        onlyVisible: false,
        search: undefined,
      })
    })

    it('builds nested tree when tree=true', async () => {
      const root = mockCategory({ id: 1, parentId: null, name: 'Cầu Lông', slug: 'cau-long' })
      const child = mockCategory({ id: 2, parentId: 1, name: 'Vợt', slug: 'vot' })
      vi.mocked(categoryRepo.findCategories).mockResolvedValue([root, child] as never)

      const result = (await categoryService.listCategories({ tree: true })) as categoryService.CategoryTreeNode[]

      expect(result).toHaveLength(1)
      expect(result[0].id).toBe(1)
      expect(result[0].children).toHaveLength(1)
      expect(result[0].children[0].id).toBe(2)
    })
  })

  describe('getCategoryById', () => {
    it('throws NotFoundError when category is hidden and requester is not ADMIN', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        mockCategory({ isVisible: false }) as never,
      )

      await expect(categoryService.getCategoryById(1, UserRole.USER)).rejects.toThrow(NotFoundError)
    })

    it('returns hidden category when requester is ADMIN', async () => {
      const hidden = mockCategory({ isVisible: false })
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(hidden as never)

      const result = await categoryService.getCategoryById(1, UserRole.ADMIN)
      expect(result).toEqual(hidden)
    })
  })

  describe('createCategory', () => {
    it('auto-generates slug and creates category', async () => {
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue(null)
      const created = mockCategory()
      vi.mocked(categoryRepo.createCategory).mockResolvedValue(created as never)

      const result = await categoryService.createCategory({
        name: 'Vợt Cầu Lông',
        isVisible: true,
      })

      expect(categoryRepo.findCategoryBySlug).toHaveBeenCalledWith('vot-cau-long')
      expect(categoryRepo.createCategory).toHaveBeenCalledWith({
        parentId: null,
        name: 'Vợt Cầu Lông',
        slug: 'vot-cau-long',
        iconUrl: null,
        isVisible: true,
      })
      expect(result).toEqual(created)
    })

    it('throws ConflictError when slug already exists', async () => {
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue({ id: 2, slug: 'vot-cau-long' })

      await expect(
        categoryService.createCategory({ name: 'Vợt Cầu Lông', isVisible: true }),
      ).rejects.toThrow(ConflictError)
    })

    it('throws NotFoundError when parentId does not exist', async () => {
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue(null)
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(null)

      await expect(
        categoryService.createCategory({ name: 'Vợt Yonex', parentId: 99, isVisible: true }),
      ).rejects.toThrow(NotFoundError)
    })
  })

  describe('updateCategory', () => {
    it('throws BadRequestError on self-parenting', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(mockCategory({ id: 1 }) as never)

      await expect(categoryService.updateCategory(1, { parentId: 1 })).rejects.toThrow(
        BadRequestError,
      )
    })

    it('throws BadRequestError on circular parent chain', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(mockCategory({ id: 1 }) as never)
      vi.mocked(categoryRepo.findCategoryParentChain)
        .mockResolvedValueOnce({ id: 2, parentId: 1 })

      await expect(categoryService.updateCategory(1, { parentId: 2 })).rejects.toThrow(
        BadRequestError,
      )
    })

    it('throws ConflictError if updated slug belongs to another category', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        mockCategory({ id: 1, slug: 'old-slug' }) as never,
      )
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue({ id: 2, slug: 'new-slug' })

      await expect(categoryService.updateCategory(1, { slug: 'new-slug' })).rejects.toThrow(
        ConflictError,
      )
    })
  })

  describe('deleteCategory', () => {
    it('throws BadRequestError when category has products', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        mockCategory({ _count: { products: 3, children: 0 } }) as never,
      )

      await expect(categoryService.deleteCategory(1)).rejects.toThrow(BadRequestError)
    })

    it('throws BadRequestError when category has children', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        mockCategory({ _count: { products: 0, children: 2 } }) as never,
      )

      await expect(categoryService.deleteCategory(1)).rejects.toThrow(BadRequestError)
    })

    it('deletes category when it has no products or children', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(mockCategory() as never)
      vi.mocked(categoryRepo.deleteCategory).mockResolvedValue(mockCategory() as never)

      const result = await categoryService.deleteCategory(1)

      expect(categoryRepo.deleteCategory).toHaveBeenCalledWith(1)
      expect(result).toEqual({ message: 'Xóa danh mục thành công' })
    })
  })
})
