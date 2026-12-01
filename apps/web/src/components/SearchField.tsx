import type { ComponentPropsWithRef } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { cn } from '../utils/cn';
import { filterSearchInputClass } from '../utils/filterStyles';

type SearchFieldProps = Omit<ComponentPropsWithRef<'input'>, 'type'> & { wrapperClassName?: string };

export function SearchField({ className, wrapperClassName, ...props }: SearchFieldProps) {
  return (
    <span className={cn('relative block min-w-0', wrapperClassName)}>
      <MagnifyingGlass aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
      <input
        autoComplete="off"
        {...props}
        type="search"
        className={cn(filterSearchInputClass, className)}
      />
    </span>
  );
}
