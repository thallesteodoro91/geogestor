export const filterBarClass =
  'geo-filter-bar geo-surface min-w-0 rounded-xl p-3';

export const filterRowClass = 'flex min-w-0 flex-wrap items-end gap-2';
export const filterSearchSlotClass = 'min-w-0 flex-[1_1_min(100%,20rem)]';
export const filterGridClass = 'grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-2';

export const filterControlClass =
  'geo-filter-control geo-field h-11 min-h-11 min-w-0 rounded-xl px-3 text-sm font-semibold outline-none';

export const filterActiveControlClass =
  'border-brand-primary-400/60 bg-brand-primary-50/45 text-brand-primary-700 ring-1 ring-brand-primary-400/15 dark:border-brand-primary-300/45 dark:bg-brand-primary-400/[0.08] dark:text-brand-primary-100 dark:ring-brand-primary-300/15';

export const filterSearchInputClass =
  `${filterControlClass} w-full pl-10 pr-3 placeholder:font-medium placeholder:text-zinc-500 placeholder:opacity-100`;

export const filterNativeSelectClass =
  `${filterControlClass} geo-native-select cursor-pointer appearance-none pr-9`;

export const filterActionClass =
  `${filterControlClass} geo-focus-ring inline-flex max-w-full items-center justify-center gap-2 px-4`;

export const filterClearButtonClass =
  `${filterActionClass} text-zinc-600 hover:text-brand-primary-600 dark:text-zinc-300 dark:hover:text-brand-primary-200`;
