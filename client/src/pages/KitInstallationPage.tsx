import { useLocation } from 'react-router-dom';
import { BarChart3, ClipboardCheck, Settings2 } from 'lucide-react';
import { KitInstallationConfigView } from '@/features/kitInstallation/KitInstallationConfigView';

export function KitInstallationPage() {
  const { pathname } = useLocation();

  const isReports = pathname === '/kit-installation/reports';
  const isConfiguration = pathname === '/kit-installation/configuration';

  if (isConfiguration) {
    return <KitInstallationConfigView />;
  }

  const title = isReports
    ? 'KIT Installation Reports'
    : isConfiguration
      ? 'KIT Installation Configuration'
      : 'KIT Installation';

  const subtitle = isReports
    ? 'View installation metrics, completion summaries, and technician performance.'
    : isConfiguration
      ? 'Configure kit types, installation checklists, and workflow settings.'
      : 'Manage and track kit installations.';

  const Icon = isReports ? BarChart3 : isConfiguration ? Settings2 : ClipboardCheck;

  const emptyTitle = isReports
    ? 'No installation reports available'
    : isConfiguration
      ? 'No configuration items yet'
      : 'No kit installations found';

  const emptyDescription = isReports
    ? 'Reports will appear here once kit installations are recorded.'
    : isConfiguration
      ? 'Add kit installation settings and checklists to get started.'
      : 'No kit installations have been created yet.';

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card p-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-medium">{emptyTitle}</h3>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{emptyDescription}</p>
      </div>
    </div>
  );
}
