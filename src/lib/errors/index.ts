/**
 * アプリケーション共通エラークラス
 */
export class AppError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500,
    public details?: any
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      details: this.details,
      stack: process.env.NODE_ENV === 'development' ? this.stack : undefined
    };
  }
}

/**
 * バリデーションエラー
 */
export class ValidationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 'VALIDATION_ERROR', 400, details);
    this.name = 'ValidationError';
  }
}

/**
 * 認証エラー
 */
export class AuthenticationError extends AppError {
  constructor(message: string = '認証が必要です') {
    super(message, 'AUTHENTICATION_ERROR', 401);
    this.name = 'AuthenticationError';
  }
}

/**
 * 認可エラー
 */
export class AuthorizationError extends AppError {
  constructor(message: string = 'この操作を実行する権限がありません') {
    super(message, 'AUTHORIZATION_ERROR', 403);
    this.name = 'AuthorizationError';
  }
}

/**
 * リソースが見つからないエラー
 */
export class NotFoundError extends AppError {
  constructor(resource: string = 'リソース') {
    super(`${resource}が見つかりません`, 'NOT_FOUND_ERROR', 404);
    this.name = 'NotFoundError';
  }
}

/**
 * 競合エラー
 */
export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 'CONFLICT_ERROR', 409);
    this.name = 'ConflictError';
  }
}

/**
 * データベースエラー
 */
export class DatabaseError extends AppError {
  constructor(message: string, originalError?: Error) {
    super(message, 'DATABASE_ERROR', 500, originalError);
    this.name = 'DatabaseError';
  }
}

/**
 * エラーハンドラー
 */
export function handleError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  
  if (error instanceof Error) {
    // Prismaエラーの場合
    if (error.name === 'PrismaClientKnownRequestError') {
      const prismaError = error as any;
      
      switch (prismaError.code) {
        case 'P2002':
          return new ConflictError('データが重複しています');
        case 'P2025':
          return new NotFoundError();
        default:
          return new DatabaseError('データベースエラーが発生しました', error);
      }
    }
    
    return new AppError(error.message, 'UNKNOWN_ERROR', 500);
  }
  
  return new AppError('予期しないエラーが発生しました', 'UNKNOWN_ERROR', 500);
}

/**
 * 非同期処理用のエラーハンドリングラッパー
 */
export function asyncHandler<T extends any[], R>(
  fn: (...args: T) => Promise<R>
) {
  return async (...args: T): Promise<R> => {
    try {
      return await fn(...args);
    } catch (error) {
      throw handleError(error);
    }
  };
}

/**
 * APIレスポンス用のエラーハンドラー
 */
export function createErrorResponse(error: AppError) {
  return Response.json(
    {
      error: {
        message: error.message,
        code: error.code,
        details: error.details
      }
    },
    { 
      status: error.statusCode,
      headers: {
        'Content-Type': 'application/json'
      }
    }
  );
}