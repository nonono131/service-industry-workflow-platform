import { Badge } from '@/components/ui/badge';
import { formatCurrency, minutesToHours } from '@/lib/utils';
import { Clock } from 'lucide-react';

interface TimeEntryCardProps {
  entry: {
    id: string;
    project: string;
    description: string;
    duration: number; // in minutes
    isBillable: boolean;
    amount: number;
    date: string;
  };
}

export function TimeEntryCard({ entry }: TimeEntryCardProps) {
  return (
    <div className="flex items-center justify-between p-3 border rounded-lg">
      <div className="flex items-start space-x-3">
        <div className="p-2 bg-blue-50 rounded-lg">
          <Clock className="h-4 w-4 text-blue-600" />
        </div>
        <div className="flex-1">
          <div className="flex items-center space-x-2">
            <h4 className="font-medium text-sm">{entry.project}</h4>
            <Badge variant={entry.isBillable ? 'default' : 'secondary'}>
              {entry.isBillable ? '請求可能' : '内部作業'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {entry.description}
          </p>
          <p className="text-xs text-muted-foreground">
            {entry.date} • {minutesToHours(entry.duration)}
          </p>
        </div>
      </div>
      <div className="text-right">
        <p className="font-semibold text-sm">
          {entry.isBillable ? formatCurrency(entry.amount) : '-'}
        </p>
      </div>
    </div>
  );
}