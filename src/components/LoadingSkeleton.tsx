import React from 'react';

export const PageSkeleton: React.FC<{ cards?: number }> = ({ cards = 4 }) => (
  <main className="flex-1 p-4 lg:p-6 space-y-6 max-w-[1600px] w-full mx-auto" aria-busy="true" aria-label="Loading workspace">
    <div className="h-8 w-56 rounded bg-light-surface-container dark:bg-dark-surface-container animate-pulse" />
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: cards }).map((_, idx) => (
        <div
          key={idx}
          className="h-24 rounded-md bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant p-4 space-y-3"
        >
          <div className="h-3 w-24 rounded bg-light-surface-container dark:bg-dark-surface-container animate-pulse" />
          <div className="h-6 w-16 rounded bg-light-surface-container dark:bg-dark-surface-container animate-pulse" />
        </div>
      ))}
    </div>
    <div className="h-80 rounded-md bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant animate-pulse" />
  </main>
);

export const EmptyStateCard: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-8 text-center space-y-3">
    <h3 className="font-title text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface">
      {title}
    </h3>
    <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md mx-auto">
      {description}
    </p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="px-3.5 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[12px] font-medium hover:opacity-95"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
