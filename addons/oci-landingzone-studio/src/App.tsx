/**
 * App.tsx — OCI Landing Zone Studio router for the statically hosted browser application.
 */

import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { getRouterBasename } from './services/pagesBase';
import './index.css';
import { ErrorNotice } from './components/FieldError';

const Dashboard = React.lazy(() => import('./pages/Dashboard'));
const WizardShell = React.lazy(() => import('./pages/WizardShell'));
const RegionReference = React.lazy(() => import('./pages/RegionReference'));
const Changelog = React.lazy(() => import('./pages/Changelog'));

const routeFallback = (
  <div role="status" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', fontFamily: 'system-ui, sans-serif' }}>
    Loading…
  </div>
);

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  constructor(props: React.PropsWithChildren) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App crash:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 40, fontFamily: 'system-ui, sans-serif', minHeight: '100vh' }}>
          <ErrorNotice title="Something went wrong">
          <p>Reload the page and try again. Your work remains in this browser when storage is available.</p>
          <button onClick={() => window.location.reload()} style={{ marginTop: 16, padding: '8px 16px', cursor: 'pointer' }}>
            Reload Page
          </button>
          </ErrorNotice>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <Router basename={getRouterBasename(import.meta.env.BASE_URL)}>
        <React.Suspense fallback={routeFallback}>
          <Routes>
            <Route path="/"       element={<Dashboard />} />
            <Route path="/lz/:id" element={<WizardShell />} />
            <Route path="/reference/regions" element={<RegionReference />} />
            <Route path="/changelog" element={<Changelog />} />
            <Route path="*"       element={<Navigate to="/" replace />} />
          </Routes>
        </React.Suspense>
        <a className="studio-feedback-link" href="mailto:oci-landing-zone-studio-feedback_grp@oracle.com">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m4 7 8 6 8-6" />
          </svg>
          Send feedback
        </a>
      </Router>
    </AppErrorBoundary>
  );
}
