/**
 * 個別プロジェクト管理API
 * 特定プロジェクトの詳細操作を提供
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const updateProjectSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).optional(),
  billingType: z.enum(['HOURLY', 'FIXED', 'RETAINER', 'CONTINGENCY']).optional(),
  hourlyRate: z.number().positive().optional(),
  fixedFee: z.number().positive().optional(),
  budget: z.number().positive().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  assignedTo: z.array(z.string().cuid()).optional(),
  tags: z.array(z.string().max(50)).optional(),
  metadata: z.record(z.any()).optional(),
});

/**
 * プロジェクト詳細取得
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const project = await prisma.project.findFirst({
      where: {
        id: params.id,
        tenantId: session.user.currentTenantId,
      },
      include: {
        creator: {
          select: { id: true, name: true, email: true },
        },
        timeEntries: {
          include: {
            user: {
              select: { id: true, name: true },
            },
          },
          orderBy: { startedAt: 'desc' },
          take: 10,
        },
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            totalAmount: true,
            issueDate: true,
            dueDate: true,
          },
          orderBy: { issueDate: 'desc' },
          take: 5,
        },
        _count: {
          select: {
            timeEntries: true,
            invoices: true,
          },
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: 'プロジェクトが見つかりません' },
        { status: 404 }
      );
    }

    // アサインされたユーザーの詳細情報を取得
    const assignedUsers = await prisma.user.findMany({
      where: {
        id: { in: project.assignedTo },
      },
      select: {
        id: true,
        name: true,
        email: true,
        profileImageUrl: true,
      },
    });

    // プロジェクト統計の計算
    const totalMinutes = project.timeEntries.reduce(
      (sum, entry) => sum + (entry.durationMinutes || 0),
      0
    );
    const billableMinutes = project.timeEntries
      .filter(entry => entry.isBillable)
      .reduce((sum, entry) => sum + (entry.durationMinutes || 0), 0);

    const totalRevenue = project.invoices
      .filter(invoice => invoice.status === 'PAID')
      .reduce((sum, invoice) => sum + Number(invoice.totalAmount), 0);

    const pendingRevenue = project.invoices
      .filter(invoice => ['DRAFT', 'SENT'].includes(invoice.status))
      .reduce((sum, invoice) => sum + Number(invoice.totalAmount), 0);

    // ユーザー別の時間統計
    const userStats = project.timeEntries.reduce((acc, entry) => {
      const userId = entry.user.id;
      if (!acc[userId]) {
        acc[userId] = {
          user: entry.user,
          totalMinutes: 0,
          billableMinutes: 0,
          entriesCount: 0,
        };
      }
      acc[userId].totalMinutes += entry.durationMinutes || 0;
      if (entry.isBillable) {
        acc[userId].billableMinutes += entry.durationMinutes || 0;
      }
      acc[userId].entriesCount++;
      return acc;
    }, {} as Record<string, any>);

    // 月別の時間統計（直近6ヶ月）
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyStats = await prisma.timeEntry.groupBy({
      by: ['startedAt'],
      where: {
        projectId: params.id,
        startedAt: { gte: sixMonthsAgo },
      },
      _sum: {
        durationMinutes: true,
      },
      _count: {
        id: true,
      },
    });

    const monthlyData = monthlyStats.reduce((acc, stat) => {
      const month = stat.startedAt.toISOString().substring(0, 7); // YYYY-MM
      if (!acc[month]) {
        acc[month] = { totalMinutes: 0, entriesCount: 0 };
      }
      acc[month].totalMinutes += stat._sum.durationMinutes || 0;
      acc[month].entriesCount += stat._count.id;
      return acc;
    }, {} as Record<string, any>);

    const response = {
      ...project,
      assignedUsers,
      stats: {
        totalHours: Math.round(totalMinutes / 60 * 100) / 100,
        billableHours: Math.round(billableMinutes / 60 * 100) / 100,
        totalRevenue,
        pendingRevenue,
        timeEntriesCount: project._count.timeEntries,
        invoicesCount: project._count.invoices,
        billableRate: totalMinutes > 0 ? Math.round((billableMinutes / totalMinutes) * 100) : 0,
        avgHourlyRevenue: billableMinutes > 0 ? Math.round((totalRevenue / billableMinutes) * 60) : 0,
        completionRate: calculateCompletionRate(project),
        budgetUsage: project.budget ? Math.round((totalRevenue / Number(project.budget)) * 100) : null,
      },
      userStats: Object.values(userStats).map((stat: any) => ({
        ...stat,
        totalHours: Math.round(stat.totalMinutes / 60 * 100) / 100,
        billableHours: Math.round(stat.billableMinutes / 60 * 100) / 100,
        billableRate: stat.totalMinutes > 0 ? Math.round((stat.billableMinutes / stat.totalMinutes) * 100) : 0,
      })),
      monthlyData: Object.entries(monthlyData).map(([month, data]: [string, any]) => ({
        month,
        totalHours: Math.round(data.totalMinutes / 60 * 100) / 100,
        entriesCount: data.entriesCount,
      })),
    };

    return NextResponse.json({ project: response });
  } catch (error) {
    console.error('プロジェクト詳細取得エラー:', error);
    return NextResponse.json(
      { error: 'サーバーエラーが発生しました' },
      { status: 500 }
    );
  }
}

/**
 * プロジェクト更新
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const validatedData = updateProjectSchema.parse(body);

    // プロジェクトの存在確認
    const existingProject = await prisma.project.findFirst({
      where: {
        id: params.id,
        tenantId: session.user.currentTenantId,
      },
    });

    if (!existingProject) {
      return NextResponse.json(
        { error: 'プロジェクトが見つかりません' },
        { status: 404 }
      );
    }

    // ステータス変更のバリデーション
    if (validatedData.status && validatedData.status !== existingProject.status) {
      const isValidTransition = validateStatusTransition(
        existingProject.status,
        validatedData.status
      );
      if (!isValidTransition) {
        return NextResponse.json(
          { error: `${existingProject.status}から${validatedData.status}への変更はできません` },
          { status: 400 }
        );
      }
    }

    // 請求タイプに応じた必須フィールドのチェック
    const billingType = validatedData.billingType || existingProject.billingType;
    if (billingType === 'HOURLY' && !validatedData.hourlyRate && !existingProject.hourlyRate) {
      return NextResponse.json(
        { error: '時間制の場合、時間単価は必須です' },
        { status: 400 }
      );
    }

    if (billingType === 'FIXED' && !validatedData.fixedFee && !existingProject.fixedFee) {
      return NextResponse.json(
        { error: '固定制の場合、固定料金は必須です' },
        { status: 400 }
      );
    }

    // 日付の妥当性チェック
    if (validatedData.startDate && validatedData.endDate) {
      const startDate = new Date(validatedData.startDate);
      const endDate = new Date(validatedData.endDate);
      if (endDate <= startDate) {
        return NextResponse.json(
          { error: '終了日は開始日より後に設定してください' },
          { status: 400 }
        );
      }
    }

    // アサインされたユーザーの検証
    if (validatedData.assignedTo) {
      const assignedUsers = await prisma.user.findMany({
        where: {
          id: { in: validatedData.assignedTo },
          tenantMemberships: {
            some: { tenantId: session.user.currentTenantId },
          },
        },
        select: { id: true },
      });

      if (assignedUsers.length !== validatedData.assignedTo.length) {
        return NextResponse.json(
          { error: '指定されたユーザーの一部が組織のメンバーではありません' },
          { status: 400 }
        );
      }
    }

    // プロジェクト更新
    const updatedProject = await prisma.project.update({
      where: { id: params.id },
      data: {
        ...(validatedData.name && { name: validatedData.name }),
        ...(validatedData.description !== undefined && { description: validatedData.description }),
        ...(validatedData.status && { status: validatedData.status }),
        ...(validatedData.billingType && { billingType: validatedData.billingType }),
        ...(validatedData.hourlyRate !== undefined && { hourlyRate: validatedData.hourlyRate }),
        ...(validatedData.fixedFee !== undefined && { fixedFee: validatedData.fixedFee }),
        ...(validatedData.budget !== undefined && { budget: validatedData.budget }),
        ...(validatedData.startDate && { startDate: new Date(validatedData.startDate) }),
        ...(validatedData.endDate && { endDate: new Date(validatedData.endDate) }),
        ...(validatedData.assignedTo && { assignedTo: validatedData.assignedTo }),
        ...(validatedData.tags && { tags: validatedData.tags }),
        ...(validatedData.metadata && { metadata: validatedData.metadata }),
      },
      include: {
        creator: {
          select: { id: true, name: true, email: true },
        },
        _count: {
          select: {
            timeEntries: true,
            invoices: true,
          },
        },
      },
    });

    // 監査ログを記録
    await prisma.auditLog.create({
      data: {
        tenantId: session.user.currentTenantId,
        userId: session.user.id,
        action: 'UPDATE',
        resourceType: 'Project',
        resourceId: params.id,
        oldValues: existingProject,
        newValues: updatedProject,
        metadata: { source: 'API' },
      },
    });

    return NextResponse.json({
      project: updatedProject,
      message: 'プロジェクトを更新しました',
    });
  } catch (error) {
    console.error('プロジェクト更新エラー:', error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'バリデーションエラー', details: error.issues },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: 'サーバーエラーが発生しました' },
      { status: 500 }
    );
  }
}

/**
 * プロジェクト削除
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // プロジェクトの存在確認
    const existingProject = await prisma.project.findFirst({
      where: {
        id: params.id,
        tenantId: session.user.currentTenantId,
      },
      include: {
        _count: {
          select: {
            timeEntries: true,
            invoices: true,
          },
        },
      },
    });

    if (!existingProject) {
      return NextResponse.json(
        { error: 'プロジェクトが見つかりません' },
        { status: 404 }
      );
    }

    // 削除可能性のチェック
    if (existingProject.status === 'ACTIVE') {
      return NextResponse.json(
        { error: 'アクティブなプロジェクトは削除できません。まずプロジェクトを完了またはキャンセルしてください。' },
        { status: 400 }
      );
    }

    if (existingProject._count.timeEntries > 0 || existingProject._count.invoices > 0) {
      return NextResponse.json(
        { error: '時間エントリーまたは請求書が関連付けられているプロジェクトは削除できません。' },
        { status: 400 }
      );
    }

    // プロジェクト削除
    await prisma.project.delete({
      where: { id: params.id },
    });

    // 監査ログを記録
    await prisma.auditLog.create({
      data: {
        tenantId: session.user.currentTenantId,
        userId: session.user.id,
        action: 'DELETE',
        resourceType: 'Project',
        resourceId: params.id,
        oldValues: existingProject,
        metadata: { source: 'API' },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'プロジェクトを削除しました',
    });
  } catch (error) {
    console.error('プロジェクト削除エラー:', error);
    return NextResponse.json(
      { error: 'サーバーエラーが発生しました' },
      { status: 500 }
    );
  }
}

// ヘルパー関数
function validateStatusTransition(from: string, to: string): boolean {
  const validTransitions: Record<string, string[]> = {
    DRAFT: ['ACTIVE', 'CANCELLED'],
    ACTIVE: ['ON_HOLD', 'COMPLETED', 'CANCELLED'],
    ON_HOLD: ['ACTIVE', 'CANCELLED'],
    COMPLETED: ['ACTIVE'], // 再開の場合
    CANCELLED: ['DRAFT'], // 復活の場合
  };

  return validTransitions[from]?.includes(to) || false;
}

function calculateCompletionRate(project: any): number {
  if (!project.startDate || !project.endDate) return 0;
  
  const start = new Date(project.startDate).getTime();
  const end = new Date(project.endDate).getTime();
  const now = new Date().getTime();
  
  if (now < start) return 0;
  if (now > end) return 100;
  
  return Math.round(((now - start) / (end - start)) * 100);
}