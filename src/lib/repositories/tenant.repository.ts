import { Tenant, TenantPlan, TenantStatus, TenantMemberRole, Prisma } from '@prisma/client';
import { BaseRepository } from './base.repository';
import { ConflictError, NotFoundError } from '@/lib/errors';

export interface CreateTenantData {
  name: string;
  slug: string;
  qiin?: string;
  plan?: TenantPlan;
  status?: TenantStatus;
  settings?: any;
}

export interface UpdateTenantData {
  name?: string;
  qiin?: string;
  plan?: TenantPlan;
  status?: TenantStatus;
  settings?: any;
}

export interface TenantFilters {
  name?: string;
  plan?: TenantPlan;
  status?: TenantStatus;
  userId?: string;
}

export interface TenantWithMembership extends Tenant {
  memberships: Array<{
    id: string;
    role: TenantMemberRole;
    joinedAt: Date;
    user: {
      id: string;
      name: string;
      email: string;
    };
  }>;
}

export class TenantRepository extends BaseRepository<Tenant> {
  /**
   * テナント作成
   */
  async create(data: CreateTenantData): Promise<Tenant> {
    try {
      return await this.prisma.tenant.create({
        data: {
          ...data,
          plan: data.plan || TenantPlan.STANDARD,
          status: data.status || TenantStatus.ACTIVE,
          settings: data.settings || {
            timezone: 'Asia/Tokyo',
            currency: 'JPY',
            language: 'ja',
            invoiceSettings: {
              defaultTaxRate: 0.1,
              paymentTerms: 30
            },
            workflowSettings: {
              approvalRequired: false,
              autoAssignment: false,
              notificationSettings: {
                email: true,
                inApp: true
              }
            }
          }
        }
      });
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictError('このスラッグは既に使用されています');
      }
      this.handleDatabaseError(error);
    }
  }

  /**
   * ID でテナント取得
   */
  async findById(id: string, includeMembers = false): Promise<Tenant | null> {
    try {
      return await this.prisma.tenant.findUnique({
        where: { id },
        include: includeMembers ? {
          memberships: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true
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
   * スラッグでテナント取得
   */
  async findBySlug(slug: string, includeMembers = false): Promise<Tenant | null> {
    try {
      return await this.prisma.tenant.findUnique({
        where: { slug },
        include: includeMembers ? {
          memberships: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true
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
   * テナント更新
   */
  async update(id: string, data: UpdateTenantData): Promise<Tenant> {
    try {
      await this.ensureExists(this.prisma.tenant, { id }, 'テナント');
      
      return await this.prisma.tenant.update({
        where: { id },
        data
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * テナント削除
   */
  async delete(id: string): Promise<void> {
    try {
      await this.ensureExists(this.prisma.tenant, { id }, 'テナント');
      
      await this.prisma.tenant.delete({
        where: { id }
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * ユーザーのテナント一覧取得
   */
  async findByUserId(userId: string): Promise<Array<Tenant & { membershipRole: TenantMemberRole; joinedAt: Date }>> {
    try {
      const memberships = await this.prisma.tenantMembership.findMany({
        where: { userId },
        include: {
          tenant: true
        },
        orderBy: {
          joinedAt: 'desc'
        }
      });

      return memberships.map(membership => ({
        ...membership.tenant,
        membershipRole: membership.role,
        joinedAt: membership.joinedAt
      }));
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * テナント一覧取得（フィルター・ページネーション対応）
   */
  async findMany(
    filters: TenantFilters = {},
    page = 1,
    limit = 20,
    sortBy = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc'
  ): Promise<{ tenants: Tenant[]; total: number }> {
    try {
      const where: Prisma.TenantWhereInput = {};
      
      if (filters.name) {
        where.name = { contains: filters.name, mode: 'insensitive' };
      }
      
      if (filters.plan) {
        where.plan = filters.plan;
      }
      
      if (filters.status) {
        where.status = filters.status;
      }
      
      if (filters.userId) {
        where.memberships = {
          some: {
            userId: filters.userId
          }
        };
      }

      const [tenants, total] = await Promise.all([
        this.prisma.tenant.findMany({
          where,
          ...this.createPaginationQuery(page, limit),
          ...this.createSortQuery(sortBy, sortOrder)
        }),
        this.prisma.tenant.count({ where })
      ]);

      return { tenants, total };
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * メンバーシップ作成
   */
  async addMember(tenantId: string, userId: string, role: TenantMemberRole) {
    try {
      // テナントとユーザーの存在確認
      await this.ensureExists(this.prisma.tenant, { id: tenantId }, 'テナント');
      await this.ensureExists(this.prisma.user, { id: userId }, 'ユーザー');
      
      return await this.prisma.tenantMembership.create({
        data: {
          tenantId,
          userId,
          role
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          tenant: {
            select: {
              id: true,
              name: true,
              slug: true
            }
          }
        }
      });
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictError('このユーザーは既にテナントのメンバーです');
      }
      this.handleDatabaseError(error);
    }
  }

  /**
   * メンバーシップ削除
   */
  async removeMember(tenantId: string, userId: string): Promise<void> {
    try {
      const membership = await this.prisma.tenantMembership.findUnique({
        where: {
          tenantId_userId: {
            tenantId,
            userId
          }
        }
      });

      if (!membership) {
        throw new NotFoundError('メンバーシップ');
      }

      await this.prisma.tenantMembership.delete({
        where: {
          tenantId_userId: {
            tenantId,
            userId
          }
        }
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * メンバーシップの役割更新
   */
  async updateMemberRole(tenantId: string, userId: string, role: TenantMemberRole) {
    try {
      const membership = await this.prisma.tenantMembership.findUnique({
        where: {
          tenantId_userId: {
            tenantId,
            userId
          }
        }
      });

      if (!membership) {
        throw new NotFoundError('メンバーシップ');
      }

      return await this.prisma.tenantMembership.update({
        where: {
          tenantId_userId: {
            tenantId,
            userId
          }
        },
        data: { role },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        }
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  /**
   * スラッグの重複チェック
   */
  async isSlugTaken(slug: string, excludeTenantId?: string): Promise<boolean> {
    try {
      const where: Prisma.TenantWhereInput = { slug };
      
      if (excludeTenantId) {
        where.id = { not: excludeTenantId };
      }

      const tenant = await this.prisma.tenant.findFirst({ where });
      return !!tenant;
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }
}