import { UserRole } from '@prisma/client';
import 'next-auth';
import 'next-auth/jwt';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: UserRole;
      currentTenantId: string | null;
      emailVerified: boolean;
      profileImageUrl?: string | null;
    }
  }

  interface User {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    currentTenantId: string | null;
    emailVerified: boolean;
    profileImageUrl?: string | null;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    role: UserRole;
    currentTenantId: string | null;
    emailVerified: boolean;
  }
}