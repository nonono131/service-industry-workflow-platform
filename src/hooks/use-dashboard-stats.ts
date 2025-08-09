import { useState, useEffect } from 'react';

export interface DashboardStats {
  totalRevenue: number;
  activeProjects: number;
  totalHours: number;
  pendingInvoices: number;
}

export interface RecentProject {
  id: string;
  name: string;
  client: string;
  status: 'active' | 'review' | 'completed' | 'on_hold';
  progress: number;
  revenue: number;
  dueDate: string;
}

export interface RecentTimeEntry {
  id: string;
  project: string;
  description: string;
  duration: number;
  isBillable: boolean;
  amount: number;
  date: string;
}

export interface DashboardData {
  stats: DashboardStats;
  recentProjects: RecentProject[];
  recentTimeEntries: RecentTimeEntry[];
  isLoading: boolean;
  error: string | null;
}

// モックデータ（実際の実装では API から取得）
const mockStats: DashboardStats = {
  totalRevenue: 2450000,
  activeProjects: 8,
  totalHours: 156,
  pendingInvoices: 3
};

const mockRecentProjects: RecentProject[] = [
  {
    id: '1',
    name: '企業法務システム開発',
    client: 'ABC法律事務所',
    status: 'active',
    progress: 75,
    revenue: 800000,
    dueDate: '2025-02-15'
  },
  {
    id: '2',
    name: '税務申告支援システム',
    client: 'XYZ会計事務所',
    status: 'review',
    progress: 90,
    revenue: 650000,
    dueDate: '2025-01-30'
  },
  {
    id: '3',
    name: 'コンサルティング業務',
    client: 'DEF コンサルティング',
    status: 'active',
    progress: 45,
    revenue: 1000000,
    dueDate: '2025-03-10'
  }
];

const mockRecentTimeEntries: RecentTimeEntry[] = [
  {
    id: '1',
    project: '企業法務システム開発',
    description: 'データベース設計の修正',
    duration: 180, // 3 hours
    isBillable: true,
    amount: 18000,
    date: '2025-01-05'
  },
  {
    id: '2',
    project: '税務申告支援システム',
    description: 'クライアントとの仕様確認ミーティング',
    duration: 120, // 2 hours
    isBillable: true,
    amount: 12000,
    date: '2025-01-05'
  },
  {
    id: '3',
    project: 'コンサルティング業務',
    description: 'プレゼンテーション資料作成',
    duration: 240, // 4 hours
    isBillable: true,
    amount: 24000,
    date: '2025-01-04'
  }
];

export function useDashboardStats(): DashboardData {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // 実際の実装では API 呼び出し
    const fetchData = async () => {
      try {
        // シミュレート：API呼び出し
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        setIsLoading(false);
      } catch (err) {
        setError('データの取得に失敗しました');
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  return {
    stats: mockStats,
    recentProjects: mockRecentProjects,
    recentTimeEntries: mockRecentTimeEntries,
    isLoading,
    error
  };
}