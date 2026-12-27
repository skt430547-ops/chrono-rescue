import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
  compact?: boolean;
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
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Caught runtime error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.fallbackTitle ?? 'Something went wrong';
    const description =
      this.props.fallbackDescription ??
      'This panel encountered a runtime error. You can retry without losing your saved local incident data.';

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="flex min-h-[240px] h-full w-full flex-col items-center justify-center rounded-lg border border-amber-500/40 bg-[#0f1722] p-6 text-center text-[#E8EEF7]"
        >
          <AlertTriangle className="h-7 w-7 text-amber-400" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-white">{title}</h3>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-300">{description}</p>
          {this.state.message && (
            <p className="mt-2 max-w-md rounded border border-[#1e293b] bg-[#080c12] px-2.5 py-1 font-mono text-[10px] text-amber-300">
              {this.state.message}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReset}
            className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-sky-500/50 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry View
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="flex min-h-screen w-full items-center justify-center bg-[#080c12] p-6 text-[#E8EEF7]"
      >
        <div className="w-full max-w-md rounded-xl border border-[#1e293b] bg-[#0f1722] p-6 text-center shadow-2xl">
          <AlertTriangle className="mx-auto h-9 w-9 text-amber-400" aria-hidden="true" />
          <h1 className="mt-3 font-display text-xl font-semibold text-white">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{description}</p>
          {this.state.message && (
            <p className="mt-3 rounded-md border border-[#1e293b] bg-[#080c12] px-3 py-2 font-mono text-[11px] text-amber-300">
              {this.state.message}
            </p>
          )}
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center rounded-lg border border-[#1e293b] bg-[#080c12] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-[#162133]"
            >
              Reload App
            </button>
          </div>
        </div>
      </div>
    );
  }
}
