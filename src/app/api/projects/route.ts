/**
 * プロジェクト管理API
 * 案件管理システムの基本CRUD操作を提供
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

// プロジェクト作成・更新用のバリデーションスキーマ
const createProjectSchema = z.object({
  name: z.string().min(1, 'プロジェクト名は必須です').max(255, 'プロジェクト名は255文字以内で入力してください'),
  description: z.string().max(1000, '説明は1000文字以内で入力してください').optional(),
  billingType: z.enum(['HOURLY', 'FIXED', 'RETAINER', 'CONTINGENCY'], {
    errorMap: () => ({ message: '有効な請求タイプを選択してください' }),
  }),
  hourlyRate: z.number().positive('時間単価は正の数値を入力してください').optional(),
  fixedFee: z.number().positive('固定料金は正の数値を入力してください').optional(),
  budget: z.number().positive('予算は正の数値を入力してください').optional(),
  startDate: z.string().datetime('有効な開始日を入力してください').optional(),
  endDate: z.string().datetime('有効な終了日を入力してください').optional(),
  assignedTo: z.array(z.string().cuid('有効なユーザーIDを指定してください')).default([]),
  tags: z.array(z.string().max(50, 'タグは50文字以内で入力してください')).default([]),
  metadata: z.record(z.any()).default({}),
});

const updateProjectSchema = createProjectSchema.partial().extend({
  status: z.enum(['DRAFT', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).optional(),
});

/**
 * プロジェクト一覧取得
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1');
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100);
    const status = searchParams.get('status');
    const billingType = searchParams.get('billingType');
    const search = searchParams.get('search');
    const assignedTo = searchParams.get('assignedTo');
    const sortBy = searchParams.get('sortBy') || 'updatedAt';
    const sortOrder = searchParams.get('sortOrder') || 'desc';

    // フィルター条件構築
    const where: any = {
      tenantId: session.user.currentTenantId,
      ...(status && { status }),
      ...(billingType && { billingType }),
      ...(assignedTo && { 
        assignedTo: {
          has: assignedTo
        } 
      }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    // ソート条件構築
    const orderBy: any = {};
    if (['name', 'status', 'billingType', 'createdAt', 'updatedAt', 'startDate', 'endDate'].includes(sortBy)) {
      orderBy[sortBy] = sortOrder === 'asc' ? 'asc' : 'desc';
    } else {
      orderBy.updatedAt = 'desc';
    }

    // データ取得
    const [projects, total] = await Promise.all([
      prisma.project.findMany({
        where,
        include: {
          creator: {
            select: { id: true, name: true, email: true },
          },
          timeEntries: {
            select: {
              id: true,
              durationMinutes: true,
              isBillable: true,
              rate: true,
            },
          },
          invoices: {
            select: {
              id: true,
              status: true,
              totalAmount: true,
            },
          },
          _count: {
            select: {
              timeEntries: true,
              invoices: true,
            },
          },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.project.count({ where }),
    ]);

    // プロジェクト統計の計算
    const projectsWithStats = projects.map(project => {
      const totalHours = project.timeEntries.reduce(
        (sum, entry) => sum + (entry.durationMinutes || 0),
        0
      ) / 60;

      const billableHours = project.timeEntries
        .filter(entry => entry.isBillable)
        .reduce((sum, entry) => sum + (entry.durationMinutes || 0), 0) / 60;

      const totalRevenue = project.invoices
        .filter(invoice => invoice.status === 'PAID')
        .reduce((sum, invoice) => sum + Number(invoice.totalAmount), 0);

      const { timeEntries, invoices, ...projectData } = project;

      return {
        ...projectData,
        stats: {
          totalHours: Math.round(totalHours * 100) / 100,
          billableHours: Math.round(billableHours * 100) / 100,
          totalRevenue,
          timeEntriesCount: project._count.timeEntries,
          invoicesCount: project._count.invoices,
          billableRate: totalHours > 0 ? Math.round((billableHours / totalHours) * 100) : 0,
          avgHourlyRevenue: billableHours > 0 ? Math.round(totalRevenue / billableHours) : 0,
        },
      };
    });

    return NextResponse.json({
      projects: projectsWithStats,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      filters: {
        status,
        billingType,
        search,
        assignedTo,
        sortBy,
        sortOrder,
      },
    });
  } catch (error) {
    console.error('プロジェクト一覧取得エラー:', error);
    return NextResponse.json(
      { error: 'サーバーエラーが発生しました' },
      { status: 500 }
    );
  }
}

/**
 * プロジェクト作成
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const validatedData = createProjectSchema.parse(body);

    // 請求タイプに応じた必須フィールドのチェック
    if (validatedData.billingType === 'HOURLY' && !validatedData.hourlyRate) {
      return NextResponse.json(
        { error: '時間制の場合、時間単価は必須です' },
        { status: 400 }
      );
    }

    if (validatedData.billingType === 'FIXED' && !validatedData.fixedFee) {
      return NextResponse.json(
        { error: '固定制の場合、固定料金は必須です' },
        { status: 400 }
      );
    }

    // 終了日が開始日より後かチェック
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

    // アサインされたユーザーが組織のメンバーかチェック
    if (validatedData.assignedTo.length > 0) {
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

    // プロジェクト作成
    const project = await prisma.project.create({
      data: {
        tenantId: session.user.currentTenantId,
        name: validatedData.name,
        description: validatedData.description,
        billingType: validatedData.billingType,
        hourlyRate: validatedData.hourlyRate,
        fixedFee: validatedData.fixedFee,
        budget: validatedData.budget,
        startDate: validatedData.startDate ? new Date(validatedData.startDate) : null,
        endDate: validatedData.endDate ? new Date(validatedData.endDate) : null,
        createdBy: session.user.id,
        assignedTo: validatedData.assignedTo,
        tags: validatedData.tags,
        metadata: validatedData.metadata,
        status: 'DRAFT', // 新規作成時は常にDRAFT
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
        action: 'CREATE',
        resourceType: 'Project',
        resourceId: project.id,
        newValues: project,
        metadata: { source: 'API' },
      },
    });

    return NextResponse.json(
      {
        project: {
          ...project,
          stats: {
            totalHours: 0,
            billableHours: 0,
            totalRevenue: 0,
            timeEntriesCount: 0,
            invoicesCount: 0,
            billableRate: 0,
            avgHourlyRevenue: 0,
          },
        },
        message: 'プロジェクトを作成しました',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('プロジェクト作成エラー:', error);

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