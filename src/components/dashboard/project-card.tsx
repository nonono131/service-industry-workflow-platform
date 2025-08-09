import { Badge } from '@/components/ui/badge';
import { formatCurrency } from '@/lib/utils';

interface ProjectCardProps {
  project: {
    id: string;
    name: string;
    client: string;
    status: 'active' | 'review' | 'completed' | 'on_hold';
    progress: number;
    revenue: number;
    dueDate: string;
  };
}

const statusColors = {
  active: 'default',
  review: 'secondary',
  completed: 'default',
  on_hold: 'destructive'
} as const;

const statusLabels = {
  active: 'アクティブ',
  review: 'レビュー中',
  completed: '完了',
  on_hold: '保留'
} as const;

export function ProjectCard({ project }: ProjectCardProps) {
  return (
    <div className="flex items-center justify-between p-3 border rounded-lg">
      <div className="flex-1">
        <div className="flex items-center space-x-2">
          <h4 className="font-medium text-sm">{project.name}</h4>
          <Badge variant={statusColors[project.status]}>
            {statusLabels[project.status]}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          {project.client} • 期限: {project.dueDate}
        </p>
        <div className="mt-2">
          <div className="flex items-center justify-between text-xs mb-1">
            <span>進捗</span>
            <span>{project.progress}%</span>
          </div>
          <div className="w-full bg-secondary rounded-full h-2">
            <div 
              className="bg-primary h-2 rounded-full transition-all" 
              style={{ width: `${project.progress}%` }}
            />
          </div>
        </div>
      </div>
      <div className="text-right ml-4">
        <p className="font-semibold text-sm">{formatCurrency(project.revenue)}</p>
      </div>
    </div>
  );
}