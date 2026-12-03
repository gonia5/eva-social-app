import React, { ErrorInfo, ReactNode } from 'react';
import { RotateCcw, AlertTriangle, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react';
import { logAppOperationError } from '../lib/devQaSandbox';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error | null;
  componentStack?: string;
  retryCount: number;
  showDetails: boolean;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  public state: State = {
    hasError: false,
    error: null,
    componentStack: '',
    retryCount: 0,
    showDetails: false,
    copied: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[вιѕнσ ErrorBoundary]', error, errorInfo);
    const componentStack = errorInfo?.componentStack?.trim() || '';
    this.setState({ componentStack });
    logAppOperationError('React ErrorBoundary', error, {
      category: 'runtime',
      source: 'RUNTIME',
      detail: componentStack.slice(0, 600),
    });
    if (typeof window !== 'undefined') {
      try {
        if (error?.name === 'URIError' || String(error?.message).toLowerCase().includes('uri')) {
          window.history.replaceState(null, '', '/');
        }
      } catch {}
    }
  }

  public componentWillUnmount() {
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
    }
  }

  private getDebugSummary = (): string => {
    const err = this.state.error;
    const message = err?.message || String(err || 'Unknown runtime error');
    const name = err?.name ? `${err.name}: ` : '';
    const stackLines = (err?.stack || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const topStackLine = stackLines.find((line, idx) => idx > 0 || !line.includes(message)) || stackLines[0] || '';
    const topComponentLine = (this.state.componentStack || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)[0] || '';

    return [
      `${name}${message}`,
      topStackLine ? `Stack: ${topStackLine}` : '',
      topComponentLine ? `Component: ${topComponentLine}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  private handleCopyDetails = async () => {
    const text = this.getDebugSummary();
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      this.setState({ copied: true });
      if (this.copyTimer) clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => {
        this.setState({ copied: false });
      }, 2000);
    } catch {}
  };

  private handleRetry = () => {
    if (this.state.retryCount < 1) {
      this.setState((prev) => ({
        hasError: false,
        error: null,
        componentStack: '',
        showDetails: false,
        copied: false,
        retryCount: prev.retryCount + 1,
      }));
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState(null, '', '/');
      } catch {}
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      const debugSummary = this.getDebugSummary();

      return (
        <div
          dir="rtl"
          className="min-h-[100dvh] w-full bg-white dark:bg-[#000000] text-[#09090B] dark:text-white flex flex-col items-center justify-center p-5 text-center transition-colors"
        >
          <div className="w-full max-w-md bg-[#F8F8FB] dark:bg-[#0B0B0F] border border-zinc-200 dark:border-white/[0.08] rounded-[28px] p-6 sm:p-8 shadow-2xl flex flex-col items-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-500 dark:text-rose-400">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h2 className="text-[19px] font-bold text-[#09090B] dark:text-white">
                عذراً، حدث خطأ غير متوقع
              </h2>
              <p className="text-[13px] text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed">
                واجهت الشاشة عطلاً مؤقتاً. يمكنك إعادة المحاولة لاستئناف التصفح فوراً.
              </p>
            </div>

            <button
              type="button"
              onClick={this.handleRetry}
              className="flex items-center justify-center gap-2 px-6 h-12 w-full rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-bold text-[14px] shadow-[0_6px_22px_rgba(192,38,211,0.35)] active:scale-[0.98] transition-transform cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>

            {/* Subtle Expandable Mobile Error Details Helper */}
            <div className="w-full flex flex-col items-center pt-1">
              <button
                type="button"
                onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors cursor-pointer"
              >
                <span>تفاصيل الخطأ</span>
                {this.state.showDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {this.state.showDetails && (
                <div className="w-full mt-2 rounded-2xl bg-[#09090E] border border-white/[0.1] p-3 text-left">
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/[0.08]">
                    <span className="text-[10.5px] font-mono text-zinc-400">Runtime Trace</span>
                    <button
                      type="button"
                      onClick={() => void this.handleCopyDetails()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer"
                    >
                      {this.state.copied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>نسخ</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="max-h-36 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-rose-200/95 select-text"
                  >
                    {debugSummary}
                  </pre>
                </div>
              )}
            </div>

            <span
              dir="ltr"
              className="text-[12px] font-semibold tracking-[0.16em] text-zinc-400 dark:text-zinc-600"
            >
              вιѕнσ
            </span>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
