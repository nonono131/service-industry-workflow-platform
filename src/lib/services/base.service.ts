import { PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/database';

/**
 * サービス基底クラス
 */
export abstract class BaseService {
  protected prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient || prisma;
  }

  /**
   * トランザクション実行
   */
  protected async transaction<T>(
    fn: (tx: PrismaClient) => Promise<T>
  ): Promise<T> {
    return await this.prisma.$transaction(fn);
  }

  /**
   * ページネーション結果の共通型
   */
  protected createPaginatedResponse<T>(
    items: T[],
    total: number,
    page: number,
    limit: number
  ) {
    const totalPages = Math.ceil(total / limit);
    const hasNextPage = page < totalPages;
    const hasPreviousPage = page > 1;

    return {
      items,
      pagination: {
        currentPage: page,
        totalPages,
        totalItems: total,
        itemsPerPage: limit,
        hasNextPage,
        hasPreviousPage
      }
    };
  }

  /**
   * 権限チェック用のヘルパー
   */
  protected hasPermission(
    userRole: string,
    requiredRole: string,
    roleHierarchy: Record<string, number>
  ): boolean {
    const userLevel = roleHierarchy[userRole] || 0;
    const requiredLevel = roleHierarchy[requiredRole] || 0;
    
    return userLevel >= requiredLevel;
  }
}