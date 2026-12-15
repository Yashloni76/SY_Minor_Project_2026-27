import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  routeName?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <main className="flex-1 p-6 flex items-center justify-center">
          <div
            role="alert"
            className="max-w-md w-full bg-light-surface-bright dark:bg-dark-surface-bright border border-light-error/30 dark:border-dark-error/30 rounded-md p-6 shadow-sm space-y-4 text-center"
          >
            <div className="w-11 h-11 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container inline-flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-title text-[18px] font-semibold">
                {this.props.routeName ? `Unable to render ${this.props.routeName}` : 'Something went wrong'}
              </h2>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {this.state.message}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[12px] font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry view
              </button>
              <a
                href="#/overview"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-[12px] font-medium"
              >
                Go to Overview
              </a>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
