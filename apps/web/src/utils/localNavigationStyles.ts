import { cn } from './cn';
import {
  geoTabButtonClass,
  geoTabIconClass,
  type GeoTone,
} from './geoTheme';

export const localNavigationBarClass =
  'max-w-full min-w-0 overflow-x-auto overscroll-x-contain pb-1';

export const localNavigationItemsClass =
  'flex min-w-max items-center gap-3';

export const localNavigationListClass =
  cn(localNavigationItemsClass, localNavigationBarClass);

export function localNavigationButtonClass(
  active: boolean,
  tone: GeoTone = 'system',
  className?: string,
) {
  return geoTabButtonClass(
    active,
    tone,
    cn(
      'h-[52px] min-h-[52px] rounded-full px-5 py-0 text-sm ring-0 shadow-none sm:px-6',
      className,
    ),
  );
}

export function localNavigationIconClass(
  active: boolean,
  tone: GeoTone = 'system',
  className?: string,
) {
  return geoTabIconClass(
    active,
    tone,
    cn('h-8 w-8 rounded-xl ring-0 shadow-none', className),
  );
}
