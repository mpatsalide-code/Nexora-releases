import { Component } from 'react';

export default class RendererErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };

    this.onWindowError = this.onWindowError.bind(this);
    this.onUnhandledRejection = this.onUnhandledRejection.bind(this);
    this.onReload = this.onReload.bind(this);
  }

  componentDidMount() {
    window.addEventListener('error', this.onWindowError);
    window.addEventListener('unhandledrejection', this.onUnhandledRejection);
  }

  componentWillUnmount() {
    window.removeEventListener('error', this.onWindowError);
    window.removeEventListener('unhandledrejection', this.onUnhandledRejection);
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Renderer component error:', error, errorInfo);
    window.nexora?.logRendererError?.(`component error: ${error?.stack || error?.message}\n${errorInfo?.componentStack || ''}`);
    this.setState({ errorInfo });
  }

  onWindowError(event) {
    const error = event.error || new Error(event.message || 'Unknown window error');
    console.error('Renderer window error:', event.message, event.filename, event.lineno, event.colno, event.error);
    window.nexora?.logRendererError?.(`window error: ${event.message} at ${event.filename}:${event.lineno}:${event.colno}\n${error?.stack || ''}`);
    this.setState({ hasError: true, error, errorInfo: null });
  }

  onUnhandledRejection(event) {
    const error = event.reason instanceof Error ? event.reason : new Error(String(event.reason));
    console.error('Renderer unhandled rejection:', event.reason);
    window.nexora?.logRendererError?.(`unhandled rejection: ${error?.stack || error?.message}`);
    this.setState({ hasError: true, error, errorInfo: null });
  }

  onReload() {
    window.location.reload();
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const message = this.state.error?.message || 'An unknown renderer error occurred.';
    const stack = this.state.error?.stack || this.state.errorInfo?.componentStack || 'No stack available.';

    return (
      <div style={{
        minHeight: '100vh',
        padding: '32px',
        background: '#111',
        color: '#fff',
        fontFamily: 'system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
      }}>
        <div style={{ maxWidth: '100%', overflowWrap: 'break-word' }}>
          <h1 style={{ margin: 0, fontSize: '2rem' }}>Nexora failed to start</h1>
          <p style={{ margin: '12px 0 0', color: '#ccc' }}>
            The renderer encountered an error while starting. The details are shown below.
          </p>
        </div>
        <div style={{ background: '#1b1b1e', border: '1px solid #3a3a3f', borderRadius: '12px', padding: '20px', overflowX: 'auto' }}>
          <strong>Error:</strong>
          <pre style={{ whiteSpace: 'pre-wrap', margin: '12px 0 0', color: '#f5f5f5' }}>{message}</pre>
          <strong>Stack:</strong>
          <pre style={{ whiteSpace: 'pre-wrap', margin: '12px 0 0', color: '#f5f5f5' }}>{stack}</pre>
        </div>
        <button
          type="button"
          onClick={this.onReload}
          style={{
            width: 'fit-content',
            background: '#a855f7',
            border: 'none',
            color: '#fff',
            padding: '12px 20px',
            borderRadius: '999px',
            cursor: 'pointer',
          }}
        >
          Reload app
        </button>
      </div>
    );
  }
}
