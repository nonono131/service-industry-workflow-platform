# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

必ず日本語で回答してください。

## Project Overview

This repository contains multiple distinct projects with different purposes:

1. **Root Level** (`/src/`): Partial implementation of a workflow platform (legacy/incomplete)
2. **Main Implementation** (`/workflow-platform/`): Complete Service Industry Workflow Automation Platform

**🚨 CRITICAL: Always work in the `workflow-platform/` directory for main development.**

### Core Platform Features (Production Ready)
- ✅ **Multi-tenant Architecture**: Hybrid approach with row-level security
- ✅ **Project & Time Management**: Full CRUD with real-time timer system  
- ✅ **Japanese Compliance**: QIIN validation, tax rates, freee integration
- ✅ **Advanced Analytics**: Multi-dimensional reporting with export capabilities
- ✅ **Workflow Automation**: Netflix Conductor integration with TypeScript client
- ✅ **Authentication & RBAC**: Lucia v3 with hierarchical permissions

### Workflow Platform Architecture

The main platform (`/workflow-platform/`) is an enterprise-grade Service Industry Workflow Automation Platform designed for the Japanese market, targeting law firms, accounting firms, and consulting businesses.

## Essential Development Commands

### Setup and Installation
```bash
# Navigate to main project directory (CRITICAL)
cd workflow-platform

# Install dependencies (REQUIRED: use legacy-peer-deps due to Lucia/Prisma compatibility)
npm install --legacy-peer-deps

# Setup environment variables
copy .env.example .env.local  # Windows
# cp .env.example .env.local  # Linux/Mac
```

### Database Operations
```bash
# Start required services
docker-compose up -d                                    # PostgreSQL + Redis
docker-compose -f docker-compose.conductor.yml up -d   # Netflix Conductor + Elasticsearch

# Prisma workflow
npx prisma generate                    # Generate client after schema changes
npx prisma migrate dev --name NAME     # Create and run migrations
npx prisma studio                      # Database GUI
npx prisma migrate reset               # Reset database (dev only)
```

### Development Workflow  
```bash
# Development server
npm run dev                # Start with Turbopack
npx kill-port 3000         # Safe port cleanup (Windows/Linux)
# NEVER use: taskkill //IM node.exe //F

# Production builds
npm run build              # Build for production
npm start                  # Start production server

# Windows-specific port cleanup (if npx kill-port fails)
netstat -ano | findstr :3000  # Find process using port 3000
taskkill /PID <pid> /F         # Kill specific PID
```

### Quality Assurance
```bash
# Individual checks
npm run lint               # ESLint
npm run lint:fix           # Auto-fix ESLint issues
npm run format             # Prettier formatting
npm run type-check         # TypeScript compilation
npm test                   # Jest tests
npm run test:coverage      # Coverage report

# Complete quality gate
npm run quality            # Runs: type-check + lint + test:ci
```

## Architecture Overview

### Multi-Tenant Architecture
- **Hybrid approach**: Premium clients get dedicated databases, standard clients share databases
- **Row-level security**: Automatic `organizationId` filtering via Prisma middleware
- **Tenant isolation**: All models include organizationId with cascade deletion

### Technology Stack
- **Framework**: Next.js 15 with App Router
- **Database**: PostgreSQL (production) / SQLite (development) with Prisma ORM
- **Authentication**: Lucia v3 with Prisma adapter
- **State Management**: Zustand (global) + TanStack Query (server state) + React Hook Form (forms)
- **UI**: Custom design system on Radix UI + Tailwind CSS
- **Workflow Engine**: Netflix Conductor integration
- **External Integrations**: freee accounting API

### Core Platform Features

#### 1. Multi-tenant Project Management
- Full CRUD project lifecycle with time tracking
- Real-time timer with start/pause/stop controls
- Multi-modal time capture (timer, manual, calendar)

#### 2. Japanese Compliance & Invoicing
- QIIN (適格請求書発行事業者番号) validation
- Multiple tax rates (8%/10%) with proper calculation
- freee accounting system integration via OAuth2

#### 3. Advanced Analytics & Reporting
- Multi-dimensional analysis (organization/department/project)
- Interactive dashboards with Chart.js/Recharts
- Export capabilities (PDF/Excel)

#### 4. Netflix Conductor Workflow Automation
- Complete Docker environment setup
- TypeScript client library with type safety
- Real-time execution monitoring and control

#### 5. Authentication & Authorization
- Lucia v3 session management
- RBAC with hierarchical permissions: OWNER → ADMIN → MANAGER → MEMBER → VIEWER
- Zustand for client-side auth state

### Database Design Principles
- **Multi-tenant by design**: Every table includes organizationId
- **Audit logging**: Comprehensive change tracking via AuditLog model
- **Japanese compliance**: QIIN validation, tax rates, currency support (JPY default)
- **Flexible pricing**: Hourly, fixed, retainer, contingency billing models

### Directory Structure (workflow-platform/)
```
src/
├── app/                          # Next.js App Router
│   ├── api/                      # API routes
│   │   ├── auth/                 # Authentication endpoints
│   │   ├── projects/             # Project management
│   │   ├── time-entries/         # Time tracking
│   │   ├── invoices/             # Billing system
│   │   ├── workflows/            # Conductor integration
│   │   └── integrations/freee/   # External service integrations
│   ├── dashboard/                # Main application pages
│   └── auth/                     # Authentication pages
├── components/
│   ├── ui/                       # Base design system (Radix + CVA)
│   ├── forms/                    # Form components with validation
│   └── [feature]/                # Feature-specific components
├── lib/
│   ├── auth/                     # Lucia configuration
│   ├── database/                 # Prisma client + middleware
│   ├── services/                 # Business logic services
│   ├── validations/              # Zod schemas
│   └── utils/                    # Utility functions
├── hooks/                        # Custom React hooks
├── store/                        # Zustand global state
└── types/                        # TypeScript definitions
```

## Development Patterns

### Adding New Features
1. **Always include organizationId** in new models for tenant isolation
2. **Use middleware** for automatic tenant filtering in Prisma queries
3. **Validate tenant access** in all API routes
4. **Include audit logging** for sensitive operations
5. **Test multi-tenant isolation**

### Component Development Pattern
1. **Base components** in `components/ui/` using Radix UI primitives
2. **Class Variance Authority (CVA)** for variant-based styling
3. **Forward refs** for proper DOM element access
4. **TypeScript interfaces** extending HTML element props

### Form Development Pattern
1. **Zod schema** for validation in `lib/validations/`
2. **React Hook Form** with `zodResolver`
3. **Error handling** and loading states
4. **Japanese localization** for all text

### API Route Development
1. Create route in `src/app/api/[endpoint]/route.ts`
2. Implement authentication middleware
3. Add tenant isolation and validation
4. Include audit logging for data changes

### Integration Development
1. **API client** in `src/lib/[service]/client.ts`
2. **Auth flow** in `src/app/api/integrations/[service]/auth/route.ts`
3. **Data sync** in `src/app/api/integrations/[service]/sync/route.ts`
4. **UI components** in `src/components/integrations/`
5. **Database models** with organizationId

## Key Configuration

### Environment Variables Required
```bash
# Database
DATABASE_URL="postgresql://postgres:password@localhost:5432/workflow_platform"

# Authentication
NEXTAUTH_SECRET="your-secret-key"

# Netflix Conductor
CONDUCTOR_SERVER_URL="http://localhost:8080"
CONDUCTOR_WORKER_BASE_URL="http://localhost:3000"

# freee Integration  
FREEE_CLIENT_ID="your-client-id"
FREEE_CLIENT_SECRET="your-client-secret"
FREEE_REDIRECT_URI="http://localhost:3000/auth/callback/freee"
FREEE_BASE_URL="https://api.freee.co.jp"
```

### Critical Installation Notes
- **Always use `npm install --legacy-peer-deps`** due to Lucia/Prisma version conflicts
- **Safe port management**: Use `npx kill-port 3000` - NEVER `taskkill //IM node.exe //F`
- **Prisma custom path**: Client generates to `src/generated/prisma`
- **Quality requirements**: 70% test coverage minimum, strict TypeScript compilation
- **Windows development**: All commands tested on Windows 11 with Node.js 20+

### Japanese Market Specialization
- **Timezone**: Asia/Tokyo default with proper date formatting
- **Currency**: JPY default with proper formatting
- **Invoice compliance**: QIIN validation, 8%/10% tax rates
- **Audit requirements**: Complete change tracking for compliance
- **freee integration**: Automated compliance reporting

## Quality Standards

The codebase enforces enterprise-level quality:
- **Automatic formatting** on save (Prettier)
- **Real-time linting** with auto-fix (ESLint) 
- **Strict TypeScript** compilation
- **70% test coverage** requirement
- **Pre-commit quality gate** via `npm run quality`

## Development Strategy

### IT導入補助金2025年度対応戦略
**重要**: このプラットフォームは開発者がIT導入補助金2025年度のITツールとして事務局に登録申請するためのものです。

**ユーザー体験設計原則:**
- **メインUI**: ワークフロー自動化・生産性向上に集中
- **補助金要素**: バックエンドで要件を満たすが、フロントエンドには過度に表示しない
- **設定画面**: 必要な場合のみ、業務設定の一部として自然に組み込み
- **価格表示**: 通常のSaaSプランとして表示

### Current Implementation Status

**Production Ready Components:**
- ✅ **Authentication & Security**: Lucia v3, RBAC, session management
- ✅ **Multi-tenant Architecture**: Hybrid approach, row-level security  
- ✅ **Database Schema**: Complete Prisma models with Japanese compliance
- ✅ **Project Management**: Full CRUD API with time tracking integration
- ✅ **Real-time Timer**: Start/pause/stop controls with status persistence
- ✅ **Invoice System**: Japanese compliance (QIIN, tax rates)
- ✅ **Advanced Analytics**: Multi-dimensional reporting with Chart.js/Recharts
- ✅ **External Integrations**: freee accounting OAuth2 integration
- ✅ **Workflow Engine**: Netflix Conductor TypeScript client
- ✅ **UI Components**: Complete design system with Radix UI + Tailwind
- ✅ **Quality Infrastructure**: ESLint, Prettier, Jest, 70% coverage

**Next Phase Priorities:**
- 🔄 **IT導入補助金2025対応**: Process code mapping, pricing plans
- 🔄 **Industry Templates**: Law firm specific workflows and document templates
- 🔄 **Enhanced Reporting**: PDF/Excel export functionality

This architecture supports enterprise-grade development focused on Japanese market requirements, regulatory compliance, and scalable multi-tenant operations with production-ready stability.