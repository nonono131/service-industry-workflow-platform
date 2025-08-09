import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowUpRight } from 'lucide-react';
import { TimeEntryCard } from './time-entry-card';
import { RecentTimeEntry } from '@/hooks/use-dashboard-stats';

interface RecentTimeEntriesCardProps {
  entries: RecentTimeEntry[];
}

export function RecentTimeEntriesCard({ entries }: RecentTimeEntriesCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>最近の作業記録</CardTitle>
          <CardDescription>
            直近の時間エントリー
          </CardDescription>
        </div>
        <Button variant="ghost" size="sm">
          すべて見る
          <ArrowUpRight className="h-4 w-4 ml-1" />
        </Button>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {entries.map((entry) => (
            <TimeEntryCard key={entry.id} entry={entry} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}