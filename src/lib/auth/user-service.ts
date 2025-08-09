import { prisma } from '@/lib/database';
import { hashPassword } from './password';
import { UserRole, TenantMemberRole, TenantPlan } from '@prisma/client';
import { AppError } from '@/lib/errors';

export interface CreateUserInput {
  email: string;
  name: string;
  password: string;
  role?: UserRole;
}

export interface CreateTenantInput {
  name: string;
  slug: string;
  qiin?: string;
  plan?: TenantPlan;
}

/**
 * ユーザー作成
 */
export async function createUser(data: CreateUserInput) {
  // メールアドレスの重複チェック
  const existingUser = await prisma.user.findUnique({
    where: { email: data.email }
  });
  
  if (existingUser) {
    throw new AppError('このメールアドレスは既に使用されています', 'EMAIL_ALREADY_EXISTS', 409);
  }
  
  // パスワードのハッシュ化
  const passwordHash = await hashPassword(data.password);
  
  // ユーザー作成
  const user = await prisma.user.create({
    data: {
      email: data.email,
      name: data.name,
      passwordHash,
      role: data.role || UserRole.MEMBER,
      emailVerified: false
    }
  });
  
  return user;
}

/**
 * テナント作成とオーナー設定
 */
export async function createTenantWithOwner(userId: string, tenantData: CreateTenantInput) {
  return await prisma.$transaction(async (tx) => {
    // スラッグの重複チェック
    const existingTenant = await tx.tenant.findUnique({
      where: { slug: tenantData.slug }
    });
    
    if (existingTenant) {
      throw new AppError('このスラッグは既に使用されています', 'SLUG_ALREADY_EXISTS', 409);
    }
    
    // テナント作成
    const tenant = await tx.tenant.create({
      data: {
        name: tenantData.name,
        slug: tenantData.slug,
        qiin: tenantData.qiin,
        plan: tenantData.plan || TenantPlan.STANDARD,
        status: 'ACTIVE',
        settings: {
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
    
    // オーナーとしてメンバーシップ作成
    await tx.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: userId,
        role: TenantMemberRole.OWNER
      }
    });
    
    // ユーザーの現在のテナントIDを更新
    await tx.user.update({
      where: { id: userId },
      data: { currentTenantId: tenant.id }
    });
    
    return tenant;
  });
}

/**
 * テナントにユーザーを招待
 */
export async function inviteUserToTenant(
  tenantId: string,
  inviterUserId: string,
  email: string,
  role: TenantMemberRole = TenantMemberRole.MEMBER
) {
  // 招待者の権限確認
  const inviterMembership = await prisma.tenantMembership.findFirst({
    where: {
      tenantId,
      userId: inviterUserId,
      role: { in: [TenantMemberRole.OWNER, TenantMemberRole.ADMIN] }
    }
  });
  
  if (!inviterMembership) {
    throw new AppError('ユーザーを招待する権限がありません', 'INSUFFICIENT_PERMISSIONS', 403);
  }
  
  // 招待されるユーザーを検索
  const user = await prisma.user.findUnique({
    where: { email }
  });
  
  if (!user) {
    throw new AppError('指定されたメールアドレスのユーザーが見つかりません', 'USER_NOT_FOUND', 404);
  }
  
  // 既存メンバーシップの確認
  const existingMembership = await prisma.tenantMembership.findUnique({
    where: {
      tenantId_userId: {
        tenantId,
        userId: user.id
      }
    }
  });
  
  if (existingMembership) {
    throw new AppError('このユーザーは既にテナントのメンバーです', 'ALREADY_MEMBER', 409);
  }
  
  // メンバーシップ作成
  const membership = await prisma.tenantMembership.create({
    data: {
      tenantId,
      userId: user.id,
      role
    },
    include: {
      user: true,
      tenant: true
    }
  });
  
  return membership;
}

/**
 * ユーザーの現在のテナントを切り替え
 */
export async function switchTenant(userId: string, tenantId: string) {
  // メンバーシップの確認
  const membership = await prisma.tenantMembership.findUnique({
    where: {
      tenantId_userId: {
        tenantId,
        userId
      }
    },
    include: {
      tenant: true
    }
  });
  
  if (!membership) {
    throw new AppError('このテナントへのアクセス権限がありません', 'NO_TENANT_ACCESS', 403);
  }
  
  // ユーザーの現在のテナントIDを更新
  const user = await prisma.user.update({
    where: { id: userId },
    data: { currentTenantId: tenantId }
  });
  
  return { user, tenant: membership.tenant };
}

/**
 * ユーザーのテナント一覧を取得
 */
export async function getUserTenants(userId: string) {
  const memberships = await prisma.tenantMembership.findMany({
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
}