import React, { useState } from 'react';
import {
  ChevronUp,
  X,
  LayoutGrid,
  Workflow,
  Users,
  ShieldCheck,
  Smartphone,
  FileSpreadsheet,
  Package,
  Truck,
} from 'lucide-react';

export type ModuleKey =
  | 'dashboard'
  | 'flow'
  | 'operators'
  | 'safety'
  | 'terminal'
  | 'reports'
  | 'inventory'
  | 'docks';

interface BottomMenuSheetProps {
  activeModule: ModuleKey;
  onSelectModule: (module: ModuleKey) => void;
  showEnterpriseModules?: boolean;
}

interface ModuleItem {
  key: ModuleKey;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  toneClass: string;
  enterpriseOnly?: boolean;
}

const MODULES: ModuleItem[] = [
  {
    key: 'dashboard',
    label: 'Centro',
    subtitle: 'KPIs y alertas',
    icon: LayoutGrid,
    toneClass: 'bg-blue-50 text-blue-600 border-blue-200',
  },
  {
    key: 'flow',
    label: 'Flujo',
    subtitle: 'Órdenes',
    icon: Workflow,
    toneClass: 'bg-violet-50 text-violet-600 border-violet-200',
  },
  {
    key: 'operators',
    label: 'Operarios',
    subtitle: 'Dotación',
    icon: Users,
    toneClass: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  },
  {
    key: 'safety',
    label: 'Seguridad',
    subtitle: 'Checklist',
    icon: ShieldCheck,
    toneClass: 'bg-amber-50 text-amber-600 border-amber-200',
  },
  {
    key: 'terminal',
    label: 'Terminal',
    subtitle: 'Registro RF',
    icon: Smartphone,
    toneClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  {
    key: 'reports',
    label: 'Reportes',
    subtitle: 'Exportar CSV',
    icon: FileSpreadsheet,
    toneClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  {
    key: 'inventory',
    label: 'Inventario',
    subtitle: 'SKU y lotes',
    icon: Package,
    toneClass: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    enterpriseOnly: true,
  },
  {
    key: 'docks',
    label: 'Andenes',
    subtitle: 'Citas y guías',
    icon: Truck,
    toneClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    enterpriseOnly: true,
  },
];

export const BottomMenuSheet: React.FC<BottomMenuSheetProps> = ({
  activeModule,
  onSelectModule,
  showEnterpriseModules = false,
}) => {
  const [open, setOpen] = useState(false);

  const visibleModules = MODULES.filter(
    (item) => !item.enterpriseOnly || showEnterpriseModules
  );

  const handleSelect = (key: ModuleKey) => {
    setOpen(false);
    onSelectModule(key);
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-x-0 bottom-14 z-40 lg:hidden px-3"
          role="dialog"
          aria-label="Menú de módulos"
        >
          <div className="max-w-md mx-auto rounded-3xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-2xl p-3 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-extrabold text-slate-900">
                Módulos
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 px-2 py-0.5"
              >
                <X className="w-3.5 h-3.5" />
                Cerrar
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {visibleModules.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.key;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelect(item.key)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-2xl border text-left transition ${
                      isActive
                        ? 'bg-blue-50/90 border-blue-300'
                        : 'bg-slate-50 hover:bg-blue-50/60 border-slate-200/80'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${item.toneClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="leading-tight min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {item.label}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navegación inferior"
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-slate-950/95 backdrop-blur-md border-t border-slate-800 px-3 py-1.5"
      >
        <div className="max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold text-white hover:bg-white/10 min-h-[42px]"
          >
            <ChevronUp
              className={`w-4 h-4 text-sky-400 transition-transform ${
                open ? 'rotate-180' : ''
              }`}
            />
            <span>Menú</span>
          </button>
        </div>
      </nav>
    </>
  );
};