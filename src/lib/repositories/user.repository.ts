import { User, UserRole, Prisma } from '@prisma/client';
import { BaseRepository } from './base.repository';
import { ConflictError, NotFoundError } from '@/lib/errors';

export interface CreateUserData {
  email: string;
  name: string;
  passwordHash: string;
  role?: UserRole;
  currentTenantId?: string;
}

export interface UpdateUserData {
  name?: string;
  email?: string;
  role?: UserRole;
  currentTenantId?: string;
  emailVerified?: boolean;
  profileImageUrl?: string;
}

export interface UserFilters {
  email?: string;
  role?: UserRole;
  tenantId?: string;
  emailVerified?: boolean;
}

export interface UserWithMemberships extends User {
  memberships: Array<{
    id: string;
    role: string;
    joinedAt: Date;
    tenant: {
      id: string;
      name: string;
      slug: string;
    };
  }>;
}

export class UserRepository extends BaseRepository<User> {
  /**
   * ユーザー作成
   */
  async create(data: CreateUserData): Promise<User> {
    try {
      return await this.prisma.user.create({
        data: {
          ...data,
          role: data.role || UserRole.MEMBER,
          emailVerified: false,
        }
      });
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictError('このメールアドレスは既に使用されています');
      }
      this.handleDatabaseError(error);
    }
  }

  /**
   * ID でユーザー取得
   */
  async findById(id: string, includeMemberships = false): Promise<User | null> {
    try {
      return await this.prisma.user.findUnique({
        where: { id },
        include: includeMemberships ? {
          memberships: {
            include: {
              tenant: {
                select: {
                  id: true,
                  name: true,
                  slug: true
                }
              }
            }
          }
        } : undefined
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * メールアドレスでユーザー取得
   */
  async findByEmail(email: string, includeMemberships = false): Promise<User | null> {
    try {
      return await this.prisma.user.findUnique({
        where: { email },
        include: includeMemberships ? {
          memberships: {
            include: {
              tenant: {
                select: {
                  id: true,
                  name: true,
                  slug: true
                }
              }
            }
          }
        } : undefined
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * ユーザー更新
   */
  async update(id: string, data: UpdateUserData): Promise<User> {
    try {
      await this.ensureExists(this.prisma.user, { id }, 'ユーザー');
      
      return await this.prisma.user.update({
        where: { id },
        data
      });
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictError('このメールアドレスは既に使用されています');
      }
      this.handleDatabaseError(error);
    }
  }

  /**
   * ユーザー削除
   */
  async delete(id: string): Promise<void> {
    try {
      await this.ensureExists(this.prisma.user, { id }, 'ユーザー');
      
      await this.prisma.user.delete({
        where: { id }
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * ユーザー一覧取得（フィルター・ページネーション対応）
   */
  async findMany(
    filters: UserFilters = {},
    page = 1,
    limit = 20,
    sortBy = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc'
  ): Promise<{ users: User[]; total: number }> {
    try {
      const where: Prisma.UserWhereInput = {};
      
      if (filters.email) {
        where.email = { contains: filters.email, mode: 'insensitive' };
      }
      
      if (filters.role) {
        where.role = filters.role;
      }
      
      if (filters.emailVerified !== undefined) {
        where.emailVerified = filters.emailVerified;
      }
      
      if (filters.tenantId) {
        where.memberships = {
          some: {
            tenantId: filters.tenantId
          }
        };
      }

      const [users, total] = await Promise.all([
        this.prisma.user.findMany({
          where,
          ...this.createPaginationQuery(page, limit),
          ...this.createSortQuery(sortBy, sortOrder)
        }),
        this.prisma.user.count({ where })
      ]);

      return { users, total };
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * テナント内のユーザー取得
   */
  async findByTenant(tenantId: string): Promise<UserWithMemberships[]> {
    try {
      return await this.prisma.user.findMany({
        where: {
          memberships: {
            some: {
              tenantId
            }
          }
        },
        include: {
          memberships: {
            where: {
              tenantId
            },
            include: {
              tenant: {
                select: {
                  id: true,
                  name: true,
                  slug: true
                }
              }
            }
          }
        }
      }) as UserWithMemberships[];
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * メールアドレスの重複チェック
   */
  async isEmailTaken(email: string, excludeUserId?: string): Promise<boolean> {
    try {
      const where: Prisma.UserWhereInput = { email };
      
      if (excludeUserId) {
        where.id = { not: excludeUserId };
      }

      const user = await this.prisma.user.findFirst({ where });
      return !!user;
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }
}