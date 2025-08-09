import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';

export function DashboardHeader() {
  return (
    <div className="flex items-center justify-between">
      <div>
        <h1 className="text-3xl font-bold text-foreground">ダッシュボード</h1>
        <p className="text-muted-foreground mt-1">
          今日は{new Date().toLocaleDateString('ja-JP')}です。お疲れ様です！
        </p>
      </div>
      <div className="flex items-center space-x-2">
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          新規プロジェクト
        </Button>
      </div>
    </div>
  );
}