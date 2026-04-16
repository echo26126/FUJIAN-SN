import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import 'antd/dist/reset.css'
import './styles/dashboard.css'

type ErrorBoundaryState = {
  hasError: boolean
  message: string
}

class RootErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '页面运行时发生异常',
    }
  }

  componentDidCatch(error: Error) {
    console.error('Root render error:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          background: 'linear-gradient(180deg, #eef3f7 0%, #f7f9fb 100%)',
        }}>
          <div style={{
            maxWidth: 680,
            width: '100%',
            background: 'rgba(255,255,255,0.94)',
            border: '1px solid rgba(15,23,42,0.08)',
            borderRadius: 24,
            boxShadow: '0 18px 50px rgba(15,23,42,0.08)',
            padding: 28,
          }}>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#10233d', marginBottom: 12 }}>页面加载异常</div>
            <div style={{ fontSize: 16, color: '#5f728c', lineHeight: 1.7, marginBottom: 16 }}>
              当前前端发生了运行时错误，页面已被保护，避免直接白屏。
            </div>
            <div style={{
              padding: 14,
              borderRadius: 16,
              background: '#f8fafc',
              color: '#17344d',
              wordBreak: 'break-word',
            }}>
              {this.state.message}
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>,
)
