import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

interface BoundaryState {
  error: string | null;
}

class RootErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  public state: BoundaryState = { error: null };

  public static getDerivedStateFromError(err: Error): BoundaryState {
    return { error: `${err.name}: ${err.message}\n${err.stack ?? ''}` };
  }

  public render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: 20,
            background: '#0b0f17',
            color: '#fca5a5',
            fontFamily: 'monospace',
            fontSize: 12,
            height: '100vh',
            overflow: 'auto'
          }}
        >
          <h3 style={{ color: '#f8fafc', marginTop: 0 }}>Ошибка запуска S7-1200 3D Sim</h3>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{this.state.error}</pre>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.clear();
              } catch {
                // ignore
              }
              window.location.reload();
            }}
            style={{
              marginTop: 12,
              padding: '10px 16px',
              background: '#00a19c',
              color: '#042f2e',
              border: 'none',
              borderRadius: 8,
              fontWeight: 700
            }}
          >
            Сбросить кэш и перезапустить
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Catch any uncaught global errors on Android WebView so screen is never silently blank
window.addEventListener('error', (ev) => {
  const root = document.getElementById('root');
  if (root && root.childElementCount === 0) {
    root.innerHTML = `<div style="padding:20px;color:#fca5a5;font-family:monospace;font-size:12px;">
      <b>Startup Error:</b><br/>${ev.message || String(ev.error)}
    </div>`;
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
