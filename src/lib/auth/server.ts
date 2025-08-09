import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from './config';
import { prisma } from '@/lib/database';
import { TenantMemberRole } from '@prisma/client';

/**
 * サーバーサイドでセッションを取得
 */
export async function getSession() {
  return await getServerSession(authOptions);
}

/**
 * 認証が必要なページ用のヘルパー
 */
export async function requireAuth() {
  const session = await getSession();
  
  if (!session) {
    redirect('/auth/login');
  }
  
  return session;
}

/**
 * テナントアクセス権限を確認
 */
export async function requireTenantAccess(tenantId: string) {
  const session = await requireAuth();
  
  const membership = await prisma.tenantMembership.findFirst({
    where: {
      userId: session.user.id,
      tenantId: tenantId
    },
    include: {
      tenant: true
    }
  });
  
  if (!membership) {
    redirect('/dashboard');
  }
  
  return {
    session,
    membership,
    tenant: membership.tenant
  };
}

/**
 * 特定の役割が必要な操作用のヘルパー
 */
export async function requireRole(
  tenantId: string,
  requiredRole: TenantMemberRole
) {
  const { session, membership } = await requireTenantAccess(tenantId);
  
  const roleHierarchy = {
    [TenantMemberRole.VIEWER]: 0,
    [TenantMemberRole.MEMBER]: 1,
    [TenantMemberRole.MANAGER]: 2,
    [TenantMemberRole.ADMIN]: 3,
    [TenantMemberRole.OWNER]: 4
  };
  
  const userRoleLevel = roleHierarchy[membership.role];
  const requiredRoleLevel = roleHierarchy[requiredRole];
  
  if (userRoleLevel < requiredRoleLevel) {
    redirect('/dashboard');
  }
  
  return { session, membership };
}

/**
 * APIルート用の認証ミドルウェア
 */
export async function validateApiRequest() {
  const session = await getSession();
  
  if (!session) {
    return null;
  }
  
  return session;
}