import { PrismaClient } from '@prisma/client';
import { DatabaseError, NotFoundError } from '@/lib/errors';

/**
 * Repository基底クラス
 */
export abstract class BaseRepository<T = any> {
  constructor(protected prisma: PrismaClient) {}

  /**
   * データベースエラーをハンドル
   */
  protected handleDatabaseError(error: any): never {
    if (error.code === 'P2025') {
      throw new NotFoundError();
    }
    
    if (error.code === 'P2002') {
      throw new DatabaseError('データが重複しています');
    }
    
    throw new DatabaseError('データベースエラーが発生しました', error);
  }

  /**
   * 存在チェック
   */
  protected async ensureExists<TModel>(
    model: any,
    where: any,
    errorMessage?: string
  ): Promise<TModel> {
    const record = await model.findUnique({ where });
    
    if (!record) {
      throw new NotFoundError(errorMessage);
    }
    
    return record;
  }

  /**
   * トランザクション実行
   */
  protected async transaction<TResult>(
    fn: (tx: PrismaClient) => Promise<TResult>
  ): Promise<TResult> {
    try {
      return await this.prisma.$transaction(fn);
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * ページネーション用のヘルパー
   */
  protected createPaginationQuery(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    return {
      skip,
      take: limit
    };
  }

  /**
   * ソート用のヘルパー
   */
  protected createSortQuery(sortBy?: string, sortOrder: 'asc' | 'desc' = 'desc') {
    if (!sortBy) return {};
    
    return {
      orderBy: {
        [sortBy]: sortOrder
      }
    };
  }
}