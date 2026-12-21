import { useLocation } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { KitInstallationConfigView } from '@/features/kitInstallation/KitInstallationConfigView';
import { KitInstallationListView } from '@/features/kitInstallation/KitInstallationListView';

export function KitInstallationPage() {
  const { pathname } = useLocation();

  if (pathname === '/kit-installation/configuration') {
    return <KitInstallationConfigView />;
  }

  if (pathname === '/kit-installation/reports') {
    return (
      <div className="w-full space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">KIT Installation Reports</h1>
              <p className="text-sm text-muted-foreground">
                View installation metrics, completion summaries, and technician performance.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <BarChart3 className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-medium">No installation reports available</h3>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Reports will appear here once kit installations are recorded.
          </p>
        </div>
      </div>
    );
  }

  return <KitInstallationListView />;
}
