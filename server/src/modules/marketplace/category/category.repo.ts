import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

const categoryWithCountInclude = {
  parent: {
    select: { id: true, name: true, slug: true },
  },
  _count: {
    select: { products: true, children: true },
  },
} as const satisfies Prisma.CategoryInclude

export interface FindCategoriesFilter {
  parentId?: number | null
  onlyVisible?: boolean
  search?: string
}

export async function findCategories(filter: FindCategoriesFilter) {
  const where: Prisma.CategoryWhereInput = {
    ...(filter.parentId !== undefined ? { parentId: filter.parentId } : {}),
    ...(filter.onlyVisible ? { isVisible: true } : {}),
    ...(filter.search
      ? { name: { contains: filter.search, mode: 'insensitive' } }
      : {}),
  }

  return prisma.category.findMany({
    where,
    include: categoryWithCountInclude,
    orderBy: [{ parentId: 'asc' }, { id: 'asc' }],
  })
}

export async function findCategoryById(id: number) {
  return prisma.category.findUnique({
    where: { id },
    include: {
      ...categoryWithCountInclude,
      children: {
        orderBy: { id: 'asc' },
        include: {
          _count: { select: { products: true } },
        },
      },
    },
  })
}

export async function findCategoryBySlug(slug: string) {
  return prisma.category.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  })
}

export async function findCategoryParentChain(id: number) {
  return prisma.category.findUnique({
    where: { id },
    select: { id: true, parentId: true },
  })
}

export async function findAllCategoryParentLinks() {
  return prisma.category.findMany({
    select: { id: true, parentId: true },
  })
}

export async function createCategory(data: {
  parentId?: number | null
  name: string
  slug: string
  iconUrl?: string | null
  isVisible: boolean
}) {
  return prisma.category.create({
    data,
    include: categoryWithCountInclude,
  })
}

export async function updateCategory(
  id: number,
  data: {
    parentId?: number | null
    name?: string
    slug?: string
    iconUrl?: string | null
    isVisible?: boolean
  },
) {
  return prisma.category.update({
    where: { id },
    data,
    include: categoryWithCountInclude,
  })
}

export async function deleteCategory(id: number) {
  return prisma.category.delete({
    where: { id },
  })
}
