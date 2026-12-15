import React from 'react';
import { Link } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';

export const NotFoundView: React.FC = () => (
  <main className="flex-1 p-6 flex items-center justify-center">
    <div className="max-w-md w-full bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-8 text-center shadow-sm space-y-4">
      <div className="w-12 h-12 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center justify-center mx-auto">
        <MapPinOff className="w-6 h-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <p className="font-mono text-[13px] text-light-primary dark:text-dark-primary font-semibold">
          404 · Route not found
        </p>
        <h1 className="font-headline text-[22px] font-semibold">Page does not exist</h1>
        <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
          The corridor or defect link you opened is not available in RoadSense.
        </p>
      </div>
      <div className="flex items-center justify-center gap-2 pt-2">
        <Link
          to="/overview"
          className="px-4 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[13px] font-medium hover:opacity-95"
        >
          Back to Overview
        </Link>
        <Link
          to="/map"
          className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-[13px] font-medium"
        >
          Open Live Map
        </Link>
      </div>
    </div>
  </main>
);
