import type { ReactNode } from 'react';
import { Funnel, X } from '@phosphor-icons/react';
import { cn } from '../utils/cn';
import { filterActionClass, filterBarClass, filterClearButtonClass, filterRowClass, filterSearchSlotClass } from '../utils/filterStyles';

interface PageFilterBarProps {
  search?: ReactNode;
  children?: ReactNode;
  controls?: ReactNode;
  filtersOpen?: boolean;
  onFiltersToggle?: () => void;
  onClear?: () => void;
  activeFilterCount?: number;
  filterPanelId?: string;
  filterLabel?: string;
  className?: string;
  panelClassName?: string;
}

export function PageFilterBar({
  search,
  children,
  controls,
  filtersOpen = false,
  onFiltersToggle,
  onClear,
  activeFilterCount = 0,
  filterPanelId,
  filterLabel = 'Filtros',
  className,
  panelClassName,
}: PageFilterBarProps) {
  const hasExpandableFilters = Boolean(children && onFiltersToggle);
  const showPanel = hasExpandableFilters && filtersOpen;
  return (
    <section aria-label="Busca e filtros" className={cn(filterBarClass, 'mx-auto mb-6 w-full max-w-[1400px]', className)}>
      <div className={filterRowClass}>
        {search ? <div className={filterSearchSlotClass}>{search}</div> : null}
        {controls}
        {hasExpandableFilters ? (
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls={filterPanelId}
            onClick={onFiltersToggle}
            className={filterActionClass}
          >
            <Funnel aria-hidden="true" className="h-4 w-4" />
            {filterLabel}
            {activeFilterCount > 0 ? (
              <span className="rounded-full bg-brand-primary-600 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                {activeFilterCount}
              </span>
            ) : null}
          </button>
        ) : null}
        {activeFilterCount > 0 && onClear ? (
          <button
            type="button"
            onClick={onClear}
            className={filterClearButtonClass}
          >
            <X aria-hidden="true" className="h-4 w-4" />
            Limpar
          </button>
        ) : null}
      </div>

      {showPanel ? (
        <div
          id={filterPanelId}
          className={cn(
            'mt-2 grid min-w-0 grid-cols-1 gap-2 border-t border-brand-border pt-2 sm:grid-cols-2 lg:grid-cols-4',
            panelClassName,
          )}
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}
