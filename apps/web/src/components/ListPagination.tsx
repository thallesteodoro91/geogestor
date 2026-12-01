import React from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { cn } from '../utils/cn';

interface ListPaginationProps {
  label: string;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  busy?: boolean;
  summary?: React.ReactNode;
  pageSizeControl?: React.ReactNode;
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
}

const numberFormat = new Intl.NumberFormat('pt-BR');
const buttonClass = 'geo-focus-ring inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent px-2.5 text-sm font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const idleClass = 'text-text-secondary hover:bg-brand-surface-subtle hover:text-text-primary';
const currentClass = 'border-brand-primary-400/60 bg-brand-primary-50 text-brand-primary-800 dark:border-brand-primary-300/55 dark:bg-brand-primary-400/15 dark:text-brand-primary-100';

function visiblePages(page: number, totalPages: number) {
  // Keep three consecutive pages in view alongside the endpoints.
  const start = Math.max(1, Math.min(page - 1, totalPages - 2));
  const pages = totalPages <= 5
    ? Array.from({ length: totalPages }, (_, index) => index + 1)
    : [...new Set([1, start, start + 1, start + 2, totalPages])];

  return pages.flatMap<number | string>((value, index) => {
    const gap = value - (pages[index - 1] ?? 0);
    if (gap === 2) return [value - 1, value];
    if (gap > 2) return [`gap-${value}`, value];
    return [value];
  });
}

export function ListPagination({
  label, page, totalPages, onPageChange, busy = false, summary, pageSizeControl,
  previousLabel = 'Anterior', nextLabel = 'Próxima', className,
}: ListPaginationProps) {
  const lastPage = Math.max(1, totalPages);
  const currentPage = Math.min(lastPage, Math.max(1, page));

  return (
    <nav
      aria-label={label}
      aria-busy={busy || undefined}
      className={cn('mt-4 flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-brand-border px-1 pt-3', className)}
    >
      <div className="min-w-0 text-sm tabular-nums text-text-secondary">
        {summary ?? <p>Página {numberFormat.format(currentPage)} de {numberFormat.format(lastPage)}</p>}
      </div>
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:ml-auto sm:justify-end">
        {pageSizeControl}
        <ul className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
          <li>
            <button type="button" aria-label={previousLabel} disabled={busy || currentPage === 1} onClick={() => onPageChange(currentPage - 1)} className={cn(buttonClass, idleClass)}>
              <CaretLeft aria-hidden="true" size={16} />
              <span className="hidden sm:inline">Anterior</span>
            </button>
          </li>
          {visiblePages(currentPage, lastPage).map((item) => typeof item === 'string' ? (
            <li key={item} aria-hidden="true" className="flex h-11 w-6 items-center justify-center text-sm text-text-secondary">…</li>
          ) : (
            <li key={item}>
              <button
                type="button"
                aria-label={`Página ${numberFormat.format(item)}`}
                aria-current={item === currentPage ? 'page' : undefined}
                disabled={busy}
                onClick={() => { if (item !== currentPage) onPageChange(item); }}
                className={cn(buttonClass, item === currentPage ? currentClass : idleClass)}
              >
                {numberFormat.format(item)}
              </button>
            </li>
          ))}
          <li>
            <button type="button" aria-label={nextLabel} disabled={busy || currentPage === lastPage} onClick={() => onPageChange(currentPage + 1)} className={cn(buttonClass, idleClass)}>
              <span className="hidden sm:inline">Próxima</span>
              <CaretRight aria-hidden="true" size={16} />
            </button>
          </li>
        </ul>
      </div>
    </nav>
  );
}
