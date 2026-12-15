import React from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppDataProvider, useAppContext } from './providers/AppDataProvider';
import { DefectDetailView } from './views/DefectDetailView';
import { DefectsView } from './views/DefectsView';
import { DevicesView } from './views/DevicesView';
import { LiveMapView } from './views/LiveMapView';
import { LoginView } from './views/LoginView';
import { NotFoundView } from './views/NotFoundView';
import { OverviewView } from './views/OverviewView';
import { ReportsView } from './views/ReportsView';
import { ReviewQueueView } from './views/ReviewQueueView';
import { SettingsView } from './views/SettingsView';
import { TripsView } from './views/TripsView';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session } = useAppContext();
  const location = useLocation();
  if (!session) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return <>{children}</>;
};

const withBoundary = (name: string, node: React.ReactNode) => (
  <ErrorBoundary routeName={name}>{node}</ErrorBoundary>
);

const AppRoutes: React.FC = () => {
  const { session } = useAppContext();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          session ? (
            <Navigate to="/overview" replace />
          ) : (
            withBoundary('Login', <LoginView />)
          )
        }
      />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/overview" replace />} />
        <Route path="overview" element={withBoundary('Overview', <OverviewView />)} />
        <Route path="map" element={withBoundary('Live GIS Map', <LiveMapView />)} />
        <Route path="defects" element={withBoundary('Defects Registry', <DefectsView />)} />
        <Route
          path="defects/:id"
          element={withBoundary('Defect Detail', <DefectDetailView />)}
        />
        <Route path="review" element={withBoundary('Review Queue', <ReviewQueueView />)} />
        <Route path="trips" element={withBoundary('Trips', <TripsView />)} />
        <Route path="devices" element={withBoundary('Devices & Sync', <DevicesView />)} />
        <Route path="reports" element={withBoundary('Reports', <ReportsView />)} />
        <Route path="settings" element={withBoundary('Settings', <SettingsView />)} />
      </Route>

      <Route path="*" element={withBoundary('Not Found', <NotFoundView />)} />
    </Routes>
  );
};

export default function App() {
  return (
    <AppDataProvider>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </AppDataProvider>
  );
}
