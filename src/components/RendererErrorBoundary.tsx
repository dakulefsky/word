import React from 'react';

interface RendererErrorBoundaryState {
  error: Error | null;
}

/**
 * Keep renderer exceptions visible instead of leaving users with an unexplained
 * black Electron window. The main process captures this console error in the
 * startup diagnostic log.
 */
export class RendererErrorBoundary extends React.Component<
  React.PropsWithChildren,
  RendererErrorBoundaryState
> {
  state: RendererErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): RendererErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Ktav renderer crashed while rendering:', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <main
          role="alert"
          style={{
            minHeight: '100vh',
            padding: '48px',
            background: '#f5f4f1',
            color: '#242424',
            fontFamily: 'Segoe UI, sans-serif',
          }}
        >
          <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Ktav encountered a display error</h1>
          <p style={{ maxWidth: '680px', lineHeight: 1.6 }}>
            The editor could not finish rendering. Work saved before the error should remain on disk; unsaved edits may not be recoverable.
            Do not choose Discard if Ktav asks about unsaved changes.
          </p>
          <pre
            style={{
              maxWidth: '900px',
              maxHeight: '240px',
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
              padding: '16px',
              background: '#fff',
              border: '1px solid #d5d5d5',
              borderRadius: '6px',
            }}
          >
            {this.state.error.message}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: '20px',
              padding: '10px 16px',
              background: '#8a6a24',
              color: '#fff',
              border: 0,
              borderRadius: '5px',
              cursor: 'pointer',
            }}
          >
            Reload Ktav
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}
