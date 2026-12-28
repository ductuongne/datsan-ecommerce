import { describe, it, expect, vi } from 'vitest'
import { UserRole } from '@/generated/prisma/client'
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
    SEPAY_QR_BASE_URL: 'https://qr.sepay.vn/img',
    SEPAY_ACCOUNT_NUMBER: '123456',
    SEPAY_BANK_CODE: 'MB',
  },
}))

vi.mock('./category.repo')

import * as categoryRepo from './category.repo'
import * as categoryService from './category.service'

type CategoryRow = Awaited<ReturnType<typeof categoryRepo.findCategories>>[number]
type CategoryDetail = NonNullable<Awaited<ReturnType<typeof categoryRepo.findCategoryById>>>

function makeCategoryRow(overrides: Partial<CategoryRow> = {}): CategoryRow {
  return {
    id: 1,
    parentId: null,
    name: 'Vợt cầu lông',
    slug: 'vot-cau-long',
    iconUrl: null,
    isVisible: true,
    parent: null,
    _count: { products: 0, children: 0 },
    ...overrides,
  }
}

function makeCategoryDetail(overrides: Partial<CategoryDetail> = {}): CategoryDetail {
  return {
    ...makeCategoryRow(),
    children: [],
    ...overrides,
  }
}

describe('category.service', () => {
  describe('listCategories', () => {
    it('chỉ lấy danh mục đang hiển thị (onlyVisible=true) cho guest hoặc USER kể cả khi truyền includeHidden=true', async () => {
      const rows = [makeCategoryRow()]
      vi.mocked(categoryRepo.findCategories).mockResolvedValue(rows)

      const result = await categoryService.listCategories(
        { includeHidden: true, search: 'vợt' },
        UserRole.USER,
      )

      expect(categoryRepo.findCategories).toHaveBeenCalledWith({
        parentId: undefined,
        onlyVisible: true,
        search: 'vợt',
      })
      expect(result).toEqual(rows)
    })

    it('cho phép ADMIN xem cả danh mục ẩn khi includeHidden=true và lọc rootOnly=true', async () => {
      vi.mocked(categoryRepo.findCategories).mockResolvedValue([])

      await categoryService.listCategories(
        { includeHidden: true, rootOnly: true },
        UserRole.ADMIN,
      )

      expect(categoryRepo.findCategories).toHaveBeenCalledWith({
        parentId: null,
        onlyVisible: false,
        search: undefined,
      })
    })

    it('ưu tiên parentId hơn rootOnly khi truy vấn danh sách phẳng', async () => {
      vi.mocked(categoryRepo.findCategories).mockResolvedValue([])

      await categoryService.listCategories({ parentId: 5, rootOnly: true })

      expect(categoryRepo.findCategories).toHaveBeenCalledWith({
        parentId: 5,
        onlyVisible: true,
        search: undefined,
      })
    })

    it('dựng đúng cây phân cấp khi tree=true, bao gồm node mồ côi đẩy lên root', async () => {
      const root = makeCategoryRow({ id: 1, parentId: null, name: 'Cầu lông' })
      const child = makeCategoryRow({ id: 2, parentId: 1, name: 'Vợt' })
      const orphan = makeCategoryRow({ id: 3, parentId: 99, name: 'Danh mục con không có cha trong kết quả' })
      vi.mocked(categoryRepo.findCategories).mockResolvedValue([root, child, orphan])

      const tree = await categoryService.listCategories({ tree: true })

      expect(categoryRepo.findCategories).toHaveBeenCalledWith({
        onlyVisible: true,
        search: undefined,
      })
      expect(tree).toEqual([
        { ...root, children: [{ ...child, children: [] }] },
        { ...orphan, children: [] },
      ])
    })
  })

  describe('getCategoryById', () => {
    it('trả về chi tiết danh mục đang hiển thị cho khách', async () => {
      const detail = makeCategoryDetail({ id: 1, isVisible: true })
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(detail)

      const result = await categoryService.getCategoryById(1)

      expect(result).toEqual(detail)
    })

    it('ném NotFoundError nếu danh mục không tồn tại', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(null)

      await expect(categoryService.getCategoryById(999)).rejects.toThrow(NotFoundError)
    })

    it('ném NotFoundError nếu danh mục bị ẩn và người xem không phải ADMIN', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        makeCategoryDetail({ id: 2, isVisible: false }),
      )

      await expect(categoryService.getCategoryById(2, UserRole.PARTNER)).rejects.toThrow(
        NotFoundError,
      )
    })

    it('cho phép ADMIN xem chi tiết danh mục bị ẩn', async () => {
      const hidden = makeCategoryDetail({ id: 2, isVisible: false })
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(hidden)

      const result = await categoryService.getCategoryById(2, UserRole.ADMIN)

      expect(result).toEqual(hidden)
    })
  })

  describe('createCategory', () => {
    it('tự sinh slug tiếng Việt chuẩn SEO và tạo danh mục thành công', async () => {
      const created = makeCategoryRow({ id: 10, name: 'Giày Đá Bóng', slug: 'giay-da-bong' })
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue(null)
      vi.mocked(categoryRepo.createCategory).mockResolvedValue(created)

      const result = await categoryService.createCategory({
        name: 'Giày Đá Bóng',
        isVisible: true,
      })

      expect(categoryRepo.findCategoryBySlug).toHaveBeenCalledWith('giay-da-bong')
      expect(categoryRepo.createCategory).toHaveBeenCalledWith({
        parentId: null,
        name: 'Giày Đá Bóng',
        slug: 'giay-da-bong',
        iconUrl: null,
        isVisible: true,
      })
      expect(result).toEqual(created)
    })

    it('ném BadRequestError nếu tên chỉ chứa ký tự đặc biệt không sinh được slug', async () => {
      await expect(
        categoryService.createCategory({ name: '!!! @@@', isVisible: true }),
      ).rejects.toThrow(BadRequestError)
      expect(categoryRepo.createCategory).not.toHaveBeenCalled()
    })

    it('ném ConflictError khi slug đã tồn tại', async () => {
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue({
        id: 1,
        slug: 'vot-tennis',
      })

      await expect(
        categoryService.createCategory({
          name: 'Vợt Tennis',
          slug: 'vot-tennis',
          isVisible: true,
        }),
      ).rejects.toThrow(ConflictError)
    })

    it('ném NotFoundError khi parentId không tồn tại', async () => {
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue(null)
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(null)

      await expect(
        categoryService.createCategory({
          name: 'Bóng Pickleball',
          parentId: 77,
          isVisible: true,
        }),
      ).rejects.toThrow(NotFoundError)
      expect(categoryRepo.createCategory).not.toHaveBeenCalled()
    })

    it('chặn tạo danh mục với slug trùng route hệ thống (cart, checkout, product)', async () => {
      await expect(
        categoryService.createCategory({ name: 'Cart', slug: 'cart', isVisible: true }),
      ).rejects.toThrow(BadRequestError)
      await expect(
        categoryService.createCategory({ name: 'Checkout', slug: 'checkout', isVisible: true }),
      ).rejects.toThrow(BadRequestError)
      await expect(
        categoryService.createCategory({ name: 'Product', slug: 'product', isVisible: true }),
      ).rejects.toThrow(BadRequestError)
      expect(categoryRepo.createCategory).not.toHaveBeenCalled()
    })

    it('tạo danh mục con thành công khi parentId hợp lệ', async () => {
      const created = makeCategoryRow({ id: 11, parentId: 3, slug: 'bong-pickleball' })
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue(null)
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(makeCategoryDetail({ id: 3 }))
      vi.mocked(categoryRepo.createCategory).mockResolvedValue(created)

      const result = await categoryService.createCategory({
        name: 'Bóng Pickleball',
        parentId: 3,
        iconUrl: 'https://cdn.example.com/icon.png',
        isVisible: false,
      })

      expect(categoryRepo.createCategory).toHaveBeenCalledWith({
        parentId: 3,
        name: 'Bóng Pickleball',
        slug: 'bong-pickleball',
        iconUrl: 'https://cdn.example.com/icon.png',
        isVisible: false,
      })
      expect(result).toEqual(created)
    })
  })

  describe('updateCategory', () => {
    it('ném NotFoundError khi danh mục cần sửa không tồn tại', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(null)

      await expect(categoryService.updateCategory(50, { name: 'Mới' })).rejects.toThrow(
        NotFoundError,
      )
    })

    it('giữ nguyên slug khi chỉ sửa tên danh mục và chỉ đổi slug khi truyền input.slug', async () => {
      const existing = makeCategoryDetail({ id: 1, name: 'Cũ', slug: 'cu' })
      const renamedOnly = makeCategoryRow({ id: 1, name: 'Áo Đấu', slug: 'cu' })
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValueOnce(existing)
      vi.mocked(categoryRepo.updateCategory).mockResolvedValueOnce(renamedOnly)

      const result = await categoryService.updateCategory(1, { name: 'Áo Đấu' })
      expect(categoryRepo.updateCategory).toHaveBeenCalledWith(1, { name: 'Áo Đấu' })
      expect(result).toEqual(renamedOnly)

      vi.mocked(categoryRepo.findCategoryById).mockResolvedValueOnce(existing)
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValueOnce(null)
      vi.mocked(categoryRepo.updateCategory).mockResolvedValueOnce(
        makeCategoryRow({ id: 1, name: 'Áo Đấu', slug: 'ao-dau' }),
      )
      await categoryService.updateCategory(1, { slug: 'ao-dau' })
      expect(categoryRepo.updateCategory).toHaveBeenLastCalledWith(1, { slug: 'ao-dau' })
    })

    it('chặn cập nhật sang slug trùng route hệ thống (cart, checkout, product)', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        makeCategoryDetail({ id: 1, slug: 'cu' }),
      )
      await expect(categoryService.updateCategory(1, { slug: 'cart' })).rejects.toThrow(
        BadRequestError,
      )
      await expect(categoryService.updateCategory(1, { slug: 'checkout' })).rejects.toThrow(
        BadRequestError,
      )
      await expect(categoryService.updateCategory(1, { slug: 'product' })).rejects.toThrow(
        BadRequestError,
      )
    })

    it('ném ConflictError khi slug mới trùng với danh mục khác', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        makeCategoryDetail({ id: 1, slug: 'cu' }),
      )
      vi.mocked(categoryRepo.findCategoryBySlug).mockResolvedValue({ id: 2, slug: 'moi' })

      await expect(categoryService.updateCategory(1, { slug: 'moi' })).rejects.toThrow(
        ConflictError,
      )
    })

    it('ném BadRequestError khi gán parentId bằng chính id danh mục', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(makeCategoryDetail({ id: 5 }))

      await expect(categoryService.updateCategory(5, { parentId: 5 })).rejects.toThrow(
        BadRequestError,
      )
    })

    it('ném BadRequestError khi phát hiện vòng lặp phân cấp cha-con (1 -> 2 -> 3, gắn cha của 1 là 3)', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(makeCategoryDetail({ id: 1 }))
      vi.mocked(categoryRepo.findAllCategoryParentLinks).mockResolvedValueOnce([
        { id: 1, parentId: null },
        { id: 2, parentId: 1 },
        { id: 3, parentId: 2 },
      ])

      await expect(categoryService.updateCategory(1, { parentId: 3 })).rejects.toThrow(
        BadRequestError,
      )
    })

    it('ném NotFoundError khi parentId mới không tồn tại trong DB', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(makeCategoryDetail({ id: 1 }))
      vi.mocked(categoryRepo.findAllCategoryParentLinks).mockResolvedValueOnce([
        { id: 1, parentId: null },
      ])

      await expect(categoryService.updateCategory(1, { parentId: 404 })).rejects.toThrow(
        NotFoundError,
      )
    })

    it('cập nhật parentId hợp lệ khi chuỗi cha không có vòng lặp', async () => {
      const updated = makeCategoryRow({ id: 2, parentId: 1 })
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(makeCategoryDetail({ id: 2 }))
      vi.mocked(categoryRepo.findAllCategoryParentLinks).mockResolvedValueOnce([
        { id: 1, parentId: null },
        { id: 2, parentId: null },
      ])
      vi.mocked(categoryRepo.updateCategory).mockResolvedValue(updated)

      const result = await categoryService.updateCategory(2, { parentId: 1, isVisible: false })

      expect(categoryRepo.updateCategory).toHaveBeenCalledWith(2, {
        parentId: 1,
        isVisible: false,
      })
      expect(result).toEqual(updated)
    })

    it('chặn slug rỗng khi updateCategory và hỗ trợ gỡ parentId = null', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValueOnce(
        makeCategoryDetail({ id: 2, parentId: 1 }),
      )
      await expect(categoryService.updateCategory(2, { slug: '   ' })).rejects.toThrow(
        BadRequestError,
      )

      const rootUpdated = makeCategoryRow({ id: 2, parentId: null })
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValueOnce(
        makeCategoryDetail({ id: 2, parentId: 1 }),
      )
      vi.mocked(categoryRepo.updateCategory).mockResolvedValueOnce(rootUpdated)
      const res = await categoryService.updateCategory(2, { parentId: null })
      expect(categoryRepo.updateCategory).toHaveBeenLastCalledWith(2, { parentId: null })
      expect(res.parentId).toBeNull()
    })
  })

  describe('deleteCategory', () => {
    it('ném NotFoundError nếu danh mục không tồn tại', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(null)

      await expect(categoryService.deleteCategory(99)).rejects.toThrow(NotFoundError)
    })

    it('ném BadRequestError nếu danh mục đang chứa sản phẩm', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        makeCategoryDetail({ id: 1, _count: { products: 3, children: 0 } }),
      )

      await expect(categoryService.deleteCategory(1)).rejects.toThrow(BadRequestError)
      expect(categoryRepo.deleteCategory).not.toHaveBeenCalled()
    })

    it('ném BadRequestError nếu danh mục đang chứa danh mục con', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        makeCategoryDetail({ id: 1, _count: { products: 0, children: 2 } }),
      )

      await expect(categoryService.deleteCategory(1)).rejects.toThrow(BadRequestError)
      expect(categoryRepo.deleteCategory).not.toHaveBeenCalled()
    })

    it('xóa thành công khi danh mục không có sản phẩm và không có danh mục con', async () => {
      vi.mocked(categoryRepo.findCategoryById).mockResolvedValue(
        makeCategoryDetail({ id: 1, _count: { products: 0, children: 0 } }),
      )
      vi.mocked(categoryRepo.deleteCategory).mockResolvedValue({
        id: 1,
        parentId: null,
        name: 'Trống',
        slug: 'trong',
        iconUrl: null,
        isVisible: true,
      })

      const result = await categoryService.deleteCategory(1)

      expect(categoryRepo.deleteCategory).toHaveBeenCalledWith(1)
      expect(result).toEqual({ message: 'Xóa danh mục thành công' })
    })
  })
})
