/**
 * リアルタイムタイマーAPI
 * 時間追跡のためのタイマー制御機能を提供
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

// タイマー開始用のバリデーションスキーマ
const startTimerSchema = z.object({
  projectId: z.string().cuid('有効なプロジェクトIDを指定してください').optional(),
  description: z.string().min(1, '作業内容の説明は必須です').max(500, '説明は500文字以内で入力してください'),
  isBillable: z.boolean().default(true),
  tags: z.array(z.string().max(50)).default([]),
});

// タイマー停止用のバリデーションスキーマ
const stopTimerSchema = z.object({
  description: z.string().max(500, '説明は500文字以内で入力してください').optional(),
  isBillable: z.boolean().optional(),
  tags: z.array(z.string().max(50)).optional(),
  rate: z.number().positive('レートは正の数値を入力してください').optional(),
});

/**
 * タイマー状態取得
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // 実行中のタイマー（終了時刻がnullの時間エントリー）を取得
    const runningTimer = await prisma.timeEntry.findFirst({
      where: {
        userId: session.user.id,
        tenantId: session.user.currentTenantId,
        endedAt: null,
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            billingType: true,
            hourlyRate: true,
          },
        },
      },
      orderBy: { startedAt: 'desc' },
    });

    if (!runningTimer) {
      return NextResponse.json({
        isRunning: false,
        timer: null,
      });
    }

    // 経過時間を計算
    const elapsedMinutes = Math.floor(
      (new Date().getTime() - new Date(runningTimer.startedAt).getTime()) / (1000 * 60)
    );

    return NextResponse.json({
      isRunning: true,
      timer: {
        id: runningTimer.id,
        projectId: runningTimer.projectId,
        project: runningTimer.project,
        description: runningTimer.description,
        startedAt: runningTimer.startedAt,
        elapsedMinutes,
        isBillable: runningTimer.isBillable,
        rate: runningTimer.rate,
        tags: runningTimer.tags,
      },
    });
  } catch (error) {
    console.error('タイマー状態取得エラー:', error);
    return NextResponse.json(
      { error: 'サーバーエラーが発生しました' },
      { status: 500 }
    );
  }
}

/**
 * タイマー開始
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const validatedData = startTimerSchema.parse(body);

    // 既に実行中のタイマーがないかチェック
    const existingTimer = await prisma.timeEntry.findFirst({
      where: {
        userId: session.user.id,
        tenantId: session.user.currentTenantId,
        endedAt: null,
      },
    });

    if (existingTimer) {
      return NextResponse.json(
        { error: '既にタイマーが実行中です。先に停止してください。' },
        { status: 400 }
      );
    }

    // プロジェクトが指定されている場合、アクセス権限をチェック
    let project = null;
    if (validatedData.projectId) {
      project = await prisma.project.findFirst({
        where: {
          id: validatedData.projectId,
          tenantId: session.user.currentTenantId,
          OR: [
            { createdBy: session.user.id },
            { assignedTo: { has: session.user.id } },
          ],
        },
        select: {
          id: true,
          name: true,
          billingType: true,
          hourlyRate: true,
          status: true,
        },
      });

      if (!project) {
        return NextResponse.json(
          { error: 'プロジェクトが見つからないか、アクセス権限がありません' },
          { status: 404 }
        );
      }

      if (project.status !== 'ACTIVE') {
        return NextResponse.json(
          { error: 'アクティブでないプロジェクトには時間を記録できません' },
          { status: 400 }
        );
      }
    }

    // デフォルトレートを設定
    let defaultRate = null;
    if (validatedData.isBillable && project?.hourlyRate) {
      defaultRate = project.hourlyRate;
    }

    // タイマー開始（新しい時間エントリーを作成）
    const timeEntry = await prisma.timeEntry.create({
      data: {
        tenantId: session.user.currentTenantId,
        userId: session.user.id,
        projectId: validatedData.projectId,
        description: validatedData.description,
        startedAt: new Date(),
        isBillable: validatedData.isBillable,
        rate: defaultRate,
        tags: validatedData.tags,
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            billingType: true,
            hourlyRate: true,
          },
        },
      },
    });

    return NextResponse.json({
      timer: {
        id: timeEntry.id,
        projectId: timeEntry.projectId,
        project: timeEntry.project,
        description: timeEntry.description,
        startedAt: timeEntry.startedAt,
        isBillable: timeEntry.isBillable,
        rate: timeEntry.rate,
        tags: timeEntry.tags,
        elapsedMinutes: 0,
      },
      message: 'タイマーを開始しました',
    }, { status: 201 });
  } catch (error) {
    console.error('タイマー開始エラー:', error);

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
 * タイマー停止
 */
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const validatedData = stopTimerSchema.parse(body);

    // 実行中のタイマーを取得
    const runningTimer = await prisma.timeEntry.findFirst({
      where: {
        userId: session.user.id,
        tenantId: session.user.currentTenantId,
        endedAt: null,
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            billingType: true,
            hourlyRate: true,
          },
        },
      },
    });

    if (!runningTimer) {
      return NextResponse.json(
        { error: '実行中のタイマーがありません' },
        { status: 400 }
      );
    }

    // 経過時間を計算
    const endTime = new Date();
    const durationMinutes = Math.max(
      1, // 最小1分
      Math.round((endTime.getTime() - new Date(runningTimer.startedAt).getTime()) / (1000 * 60))
    );

    // タイマー停止（時間エントリーを更新）
    const updatedTimeEntry = await prisma.timeEntry.update({
      where: { id: runningTimer.id },
      data: {
        endedAt: endTime,
        durationMinutes,
        description: validatedData.description || runningTimer.description,
        isBillable: validatedData.isBillable ?? runningTimer.isBillable,
        rate: validatedData.rate ?? runningTimer.rate,
        tags: validatedData.tags || runningTimer.tags,
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            billingType: true,
            hourlyRate: true,
          },
        },
      },
    });

    // 予想収益を計算
    let estimatedRevenue = 0;
    if (updatedTimeEntry.isBillable && updatedTimeEntry.rate) {
      estimatedRevenue = (durationMinutes / 60) * Number(updatedTimeEntry.rate);
    }

    return NextResponse.json({
      timeEntry: {
        id: updatedTimeEntry.id,
        projectId: updatedTimeEntry.projectId,
        project: updatedTimeEntry.project,
        description: updatedTimeEntry.description,
        startedAt: updatedTimeEntry.startedAt,
        endedAt: updatedTimeEntry.endedAt,
        durationMinutes: updatedTimeEntry.durationMinutes,
        isBillable: updatedTimeEntry.isBillable,
        rate: updatedTimeEntry.rate,
        tags: updatedTimeEntry.tags,
        estimatedRevenue: Math.round(estimatedRevenue),
      },
      message: 'タイマーを停止しました',
    });
  } catch (error) {
    console.error('タイマー停止エラー:', error);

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
 * タイマーキャンセル（実行中のタイマーを削除）
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !session.user.currentTenantId) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // 実行中のタイマーを取得
    const runningTimer = await prisma.timeEntry.findFirst({
      where: {
        userId: session.user.id,
        tenantId: session.user.currentTenantId,
        endedAt: null,
      },
    });

    if (!runningTimer) {
      return NextResponse.json(
        { error: '実行中のタイマーがありません' },
        { status: 400 }
      );
    }

    // タイマーをキャンセル（時間エントリーを削除）
    await prisma.timeEntry.delete({
      where: { id: runningTimer.id },
    });

    return NextResponse.json({
      success: true,
      message: 'タイマーをキャンセルしました',
    });
  } catch (error) {
    console.error('タイマーキャンセルエラー:', error);
    return NextResponse.json(
      { error: 'サーバーエラーが発生しました' },
      { status: 500 }
    );
  }
}