import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowUpRight } from 'lucide-react';
import { ProjectCard } from './project-card';
import { RecentProject } from '@/hooks/use-dashboard-stats';

interface RecentProjectsCardProps {
  projects: RecentProject[];
}

export function RecentProjectsCard({ projects }: RecentProjectsCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>最近のプロジェクト</CardTitle>
          <CardDescription>
            進行中のプロジェクトの状況
          </CardDescription>
        </div>
        <Button variant="ghost" size="sm">
          すべて見る
          <ArrowUpRight className="h-4 w-4 ml-1" />
        </Button>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}