import { TrendingUp, BarChart3, Clock, FileText } from 'lucide-react';
import { StatsCard } from './stats-card';
import { formatCurrency } from '@/lib/utils';
import { DashboardStats } from '@/hooks/use-dashboard-stats';

interface DashboardStatsGridProps {
  stats: DashboardStats;
}

export function DashboardStatsGrid({ stats }: DashboardStatsGridProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      <StatsCard
        title="総売上"
        value={formatCurrency(stats.totalRevenue)}
        icon={TrendingUp}
        trend={{
          value: '+12.5%',
          label: '前月比',
          color: 'green'
        }}
      />
      
      <StatsCard
        title="アクティブプロジェクト"
        value={stats.activeProjects}
        subtitle="今月開始: 3件"
        icon={BarChart3}
        trend={{
          value: '3件',
          label: '',
          color: 'blue'
        }}
      />
      
      <StatsCard
        title="今月の作業時間"
        value={`${stats.totalHours}時間`}
        subtitle="請求可能時間: 142時間"
        icon={Clock}
        trend={{
          value: '142時間',
          label: '',
          color: 'green'
        }}
      />
      
      <StatsCard
        title="未払い請求書"
        value={`${stats.pendingInvoices}件`}
        subtitle="総額: ¥580,000"
        icon={FileText}
        trend={{
          value: '¥580,000',
          label: '',
          color: 'orange'
        }}
      />
    </div>
  );
}