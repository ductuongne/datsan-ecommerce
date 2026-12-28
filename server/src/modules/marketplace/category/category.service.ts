import { UserRole } from '@/generated/prisma/client'
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '@/common/errors'
import { toSlug } from '@/common/helpers'
import * as categoryRepo from './category.repo'
import type {
  CreateCategoryBodyInput,
  GetCategoriesQueryInput,
  UpdateCategoryBodyInput,
} from './category.schema'

const RESERVED_CATEGORY_SLUGS = new Set(['cart', 'checkout', 'product'])

type CategoryRow = Awaited<ReturnType<typeof categoryRepo.findCategories>>[number]

export interface CategoryTreeNode extends CategoryRow {
  children: CategoryTreeNode[]
}

function buildCategoryTree(rows: CategoryRow[]): CategoryTreeNode[] {
  const nodeMap = new Map<number, CategoryTreeNode>()
  const roots: CategoryTreeNode[] = []

  for (const row of rows) {
    nodeMap.set(row.id, { ...row, children: [] })
  }

  for (const node of nodeMap.values()) {
    if (node.parentId !== null && nodeMap.has(node.parentId)) {
      nodeMap.get(node.parentId)!.children.push(node)
    } else {
      roots.push(node)
    }
  }

  return roots
}

async function assertNoCircularParent(categoryId: number, newParentId: number): Promise<void> {
  if (categoryId === newParentId) {
    throw new BadRequestError('Danh mục không thể là danh mục cha của chính nó')
  }
  const links = await categoryRepo.findAllCategoryParentLinks()
  const parentMap = new Map<number, number | null>(links.map((n) => [n.id, n.parentId]))

  if (!parentMap.has(newParentId)) {
    throw new NotFoundError(`Danh mục cha #${newParentId} không tồn tại`)
  }

  let cursor: number | null = newParentId
  const visited = new Set<number>([categoryId])
  while (cursor !== null) {
    if (visited.has(cursor)) {
      throw new BadRequestError('Phát hiện vòng lặp phân cấp danh mục')
    }
    visited.add(cursor)
    const nextParent = parentMap.get(cursor)
    if (nextParent === undefined) {
      throw new NotFoundError(`Danh mục cha #${newParentId} không tồn tại`)
    }
    cursor = nextParent
  }
}

export async function listCategories(
  query: GetCategoriesQueryInput,
  requesterRole?: UserRole,
) {
  const canSeeHidden = requesterRole === UserRole.ADMIN && query.includeHidden === true
  const onlyVisible = !canSeeHidden

  if (query.tree) {
    const allRows = await categoryRepo.findCategories({
      onlyVisible,
      search: query.search,
    })
    return buildCategoryTree(allRows)
  }

  const parentFilter =
    query.parentId !== undefined
      ? query.parentId
      : query.rootOnly
        ? null
        : undefined

  return categoryRepo.findCategories({
    parentId: parentFilter,
    onlyVisible,
    search: query.search,
  })
}

export async function getCategoryById(id: number, requesterRole?: UserRole) {
  const category = await categoryRepo.findCategoryById(id)
  if (!category || (!category.isVisible && requesterRole !== UserRole.ADMIN)) {
    throw new NotFoundError('Danh mục không tồn tại')
  }
  return category
}

export async function createCategory(input: CreateCategoryBodyInput) {
  const slug = input.slug ? input.slug : toSlug(input.name).replace(/^-+|-+$/g, '')
  if (!slug) {
    throw new BadRequestError('Không thể tạo slug hợp lệ từ tên danh mục')
  }
  if (RESERVED_CATEGORY_SLUGS.has(slug)) {
    throw new BadRequestError(`Slug "${slug}" trùng với đường dẫn hệ thống`)
  }

  const [existingSlug, parent] = await Promise.all([
    categoryRepo.findCategoryBySlug(slug),
    input.parentId !== undefined && input.parentId !== null
      ? categoryRepo.findCategoryById(input.parentId)
      : Promise.resolve(undefined),
  ])

  if (existingSlug) {
    throw new ConflictError(`Slug "${slug}" đã tồn tại`)
  }
  if (input.parentId !== undefined && input.parentId !== null && !parent) {
    throw new NotFoundError(`Danh mục cha #${input.parentId} không tồn tại`)
  }

  return categoryRepo.createCategory({
    parentId: input.parentId ?? null,
    name: input.name,
    slug,
    iconUrl: input.iconUrl ?? null,
    isVisible: input.isVisible ?? true,
  })
}

export async function updateCategory(id: number, input: UpdateCategoryBodyInput) {
  const existing = await categoryRepo.findCategoryById(id)
  if (!existing) {
    throw new NotFoundError('Danh mục không tồn tại')
  }

  const nextSlug = input.slug?.trim()
  if (input.slug !== undefined && !nextSlug) {
    throw new BadRequestError('Slug danh mục không hợp lệ')
  }
  if (nextSlug && RESERVED_CATEGORY_SLUGS.has(nextSlug)) {
    throw new BadRequestError(`Slug "${nextSlug}" trùng với đường dẫn hệ thống`)
  }

  if (nextSlug && nextSlug !== existing.slug) {
    const duplicated = await categoryRepo.findCategoryBySlug(nextSlug)
    if (duplicated && duplicated.id !== id) {
      throw new ConflictError(`Slug "${nextSlug}" đã tồn tại`)
    }
  }

  if (input.parentId !== undefined && input.parentId !== null) {
    await assertNoCircularParent(id, input.parentId)
  }

  return categoryRepo.updateCategory(id, {
    ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
    ...(input.iconUrl !== undefined ? { iconUrl: input.iconUrl } : {}),
    ...(input.isVisible !== undefined ? { isVisible: input.isVisible } : {}),
  })
}

export async function deleteCategory(id: number) {
  const existing = await categoryRepo.findCategoryById(id)
  if (!existing) {
    throw new NotFoundError('Danh mục không tồn tại')
  }

  if (existing._count.products > 0) {
    throw new BadRequestError(
      `Không thể xóa danh mục đang có ${existing._count.products} sản phẩm. Hãy chuyển sản phẩm sang danh mục khác trước`,
    )
  }

  if (existing._count.children > 0) {
    throw new BadRequestError(
      `Không thể xóa danh mục đang có ${existing._count.children} danh mục con`,
    )
  }

  await categoryRepo.deleteCategory(id)
  return { message: 'Xóa danh mục thành công' }
}
