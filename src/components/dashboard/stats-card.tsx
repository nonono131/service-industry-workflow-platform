import { LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface StatsCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: {
    value: string;
    label: string;
    color: 'green' | 'red' | 'blue' | 'orange';
  };
}

const trendColors = {
  green: 'text-green-600',
  red: 'text-red-600',
  blue: 'text-blue-600',
  orange: 'text-orange-600'
} as const;

export function StatsCard({ title, value, subtitle, icon: Icon, trend }: StatsCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {(subtitle || trend) && (
          <p className="text-xs text-muted-foreground">
            {subtitle}
            {trend && (
              <>
                {subtitle && ' '}
                <span className={trendColors[trend.color]}>
                  {trend.value}
                </span>
                {trend.label && ` ${trend.label}`}
              </>
            )}
          </p>
        )}
      </CardContent>
    </Card>
  );
}