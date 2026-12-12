import { useLocation } from 'react-router-dom';
import { BarChart3, FileText, Settings2 } from 'lucide-react';

export function SalesPage() {
  const { pathname } = useLocation();

  const isReports = pathname === '/sales/reports';
  const isConfiguration = pathname === '/sales/configuration';

  const title = isReports
    ? 'Sales Reports'
    : isConfiguration
      ? 'Sales Configuration'
      : 'Sales Invoice';

  const subtitle = isReports
    ? 'View sales metrics, invoice summaries, and performance reports.'
    : isConfiguration
      ? 'Configure invoice templates, taxes, and sales workflow settings.'
      : 'Create and manage sales invoices.';

  const Icon = isReports ? BarChart3 : isConfiguration ? Settings2 : FileText;

  const emptyTitle = isReports
    ? 'No sales reports available'
    : isConfiguration
      ? 'No configuration items yet'
      : 'No sales invoices found';

  const emptyDescription = isReports
    ? 'Reports will appear here once sales invoices are recorded.'
    : isConfiguration
      ? 'Add sales settings and invoice templates to get started.'
      : 'No sales invoices have been created yet.';

  return (
    <div className="space-y-6 p-6">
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