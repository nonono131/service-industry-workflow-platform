import { User, UserRole, TenantMemberRole, TenantPlan } from '@prisma/client';
import { BaseService } from './base.service';
import { UserRepository, CreateUserData, UpdateUserData, UserFilters } from '@/lib/repositories/user.repository';
import { TenantRepository, CreateTenantData } from '@/lib/repositories/tenant.repository';
import { ValidationError, ConflictError, NotFoundError, AuthorizationError } from '@/lib/errors';
import { hashPassword, validatePasswordStrength } from '@/lib/auth/password';

export interface CreateUserInput {
  email: string;
  name: string;
  password: string;
  role?: UserRole;
}

export interface CreateUserWithTenantInput extends CreateUserInput {
  tenant: {
    name: string;
    slug: string;
    qiin?: string;
    plan?: TenantPlan;
  };
}

export interface UpdateUserInput {
  name?: string;
  email?: string;
  role?: UserRole;
}

export interface UserListOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  filters?: UserFilters;
}

export class UserService extends BaseService {
  private userRepository: UserRepository;
  private tenantRepository: TenantRepository;

  constructor() {
    super();
    this.userRepository = new UserRepository(this.prisma);
    this.tenantRepository = new TenantRepository(this.prisma);
  }

  /**
   * ユーザー作成
   */
  async createUser(input: CreateUserInput): Promise<User> {
    // バリデーション
    await this.validateUserInput(input);

    // パスワード強度チェック
    const passwordValidation = validatePasswordStrength(input.password);
    if (!passwordValidation.isValid) {
      throw new ValidationError('パスワードが要件を満たしていません', {
        errors: passwordValidation.errors
      });
    }

    // パスワードハッシュ化
    const passwordHash = await hashPassword(input.password);

    const userData: CreateUserData = {
      email: input.email,
      name: input.name,
      passwordHash,
      role: input.role
    };

    return await this.userRepository.create(userData);
  }

  /**
   * ユーザーとテナントを同時作成
   */
  async createUserWithTenant(input: CreateUserWithTenantInput): Promise<{
    user: User;
    tenant: any;
  }> {
    return await this.transaction(async (tx) => {
      const userRepo = new UserRepository(tx);
      const tenantRepo = new TenantRepository(tx);

      // ユーザー作成
      const passwordHash = await hashPassword(input.password);
      const user = await userRepo.create({
        email: input.email,
        name: input.name,
        passwordHash,
        role: input.role || UserRole.MEMBER
      });

      // テナント作成
      const tenant = await tenantRepo.create(input.tenant);

      // オーナーとしてメンバーシップ作成
      await tenantRepo.addMember(tenant.id, user.id, TenantMemberRole.OWNER);

      // ユーザーの現在のテナントIDを更新
      await userRepo.update(user.id, { currentTenantId: tenant.id });

      return { user, tenant };
    });
  }

  /**
   * ユーザー取得
   */
  async getUserById(id: string, includeMemberships = false): Promise<User> {
    const user = await this.userRepository.findById(id, includeMemberships);
    
    if (!user) {
      throw new NotFoundError('ユーザー');
    }
    
    return user;
  }

  /**
   * メールアドレスでユーザー取得
   */
  async getUserByEmail(email: string, includeMemberships = false): Promise<User | null> {
    return await this.userRepository.findByEmail(email, includeMemberships);
  }

  /**
   * ユーザー更新
   */
  async updateUser(id: string, input: UpdateUserInput, requesterId?: string): Promise<User> {
    // 自分自身またはシステム管理者のみ更新可能
    if (requesterId && id !== requesterId) {
      const requester = await this.getUserById(requesterId);
      if (requester.role !== UserRole.SYSTEM_ADMIN) {
        throw new AuthorizationError('他のユーザーを更新する権限がありません');
      }
    }

    // メールアドレスの重複チェック
    if (input.email) {
      const isEmailTaken = await this.userRepository.isEmailTaken(input.email, id);
      if (isEmailTaken) {
        throw new ConflictError('このメールアドレスは既に使用されています');
      }
    }

    return await this.userRepository.update(id, input);
  }

  /**
   * ユーザー削除
   */
  async deleteUser(id: string, requesterId?: string): Promise<void> {
    // 自分自身またはシステム管理者のみ削除可能
    if (requesterId && id !== requesterId) {
      const requester = await this.getUserById(requesterId);
      if (requester.role !== UserRole.SYSTEM_ADMIN) {
        throw new AuthorizationError('他のユーザーを削除する権限がありません');
      }
    }

    await this.userRepository.delete(id);
  }

  /**
   * ユーザー一覧取得
   */
  async getUserList(options: UserListOptions = {}) {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      filters = {}
    } = options;

    const { users, total } = await this.userRepository.findMany(
      filters,
      page,
      limit,
      sortBy,
      sortOrder
    );

    return this.createPaginatedResponse(users, total, page, limit);
  }

  /**
   * テナント内のユーザー一覧取得
   */
  async getUsersByTenant(tenantId: string) {
    return await this.userRepository.findByTenant(tenantId);
  }

  /**
   * ユーザーのテナント一覧取得
   */
  async getUserTenants(userId: string) {
    return await this.tenantRepository.findByUserId(userId);
  }

  /**
   * テナント切り替え
   */
  async switchTenant(userId: string, tenantId: string) {
    // ユーザーがテナントのメンバーかチェック
    const tenants = await this.getUserTenants(userId);
    const targetTenant = tenants.find(t => t.id === tenantId);
    
    if (!targetTenant) {
      throw new AuthorizationError('このテナントへのアクセス権限がありません');
    }

    // 現在のテナントIDを更新
    const user = await this.userRepository.update(userId, {
      currentTenantId: tenantId
    });

    return { user, tenant: targetTenant };
  }

  /**
   * ユーザー入力バリデーション
   */
  private async validateUserInput(input: CreateUserInput): Promise<void> {
    const errors: string[] = [];

    // メール形式チェック
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(input.email)) {
      errors.push('有効なメールアドレスを入力してください');
    }

    // 名前チェック
    if (!input.name.trim()) {
      errors.push('名前を入力してください');
    }

    // メール重複チェック
    const existingUser = await this.userRepository.findByEmail(input.email);
    if (existingUser) {
      errors.push('このメールアドレスは既に使用されています');
    }

    if (errors.length > 0) {
      throw new ValidationError('入力内容に問題があります', { errors });
    }
  }
}