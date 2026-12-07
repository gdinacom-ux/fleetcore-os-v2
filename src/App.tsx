import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TenantThemeProvider } from './hooks/useTenantTheme';
import { DriverMobileApp } from './pages/DriverMobileApp';
import { LoginPage } from './pages/LoginPage';
import { SuperAdminConsole } from './pages/SuperAdminConsole';
import { WorkspaceShell } from './pages/WorkspaceShell';
import { useFleetStore } from './store/useFleetStore';

export function App() {
  const user = useFleetStore((s) => s.user);

  const defaultRouteForUser = () => {
    if (!user) return '/login';
    if (user.role === 'super_admin') return '/super-admin';
    if (user.role === 'driver') return '/driver';
    return '/workspace';
  };

  return (
    <TenantThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={user ? <Navigate to={defaultRouteForUser()} replace /> : <LoginPage />} />
          <Route
            path="/super-admin/*"
            element={
              user?.role === 'super_admin' ? (
                <SuperAdminConsole initialTab="tenants" />
              ) : (
                <Navigate to={defaultRouteForUser()} replace />
              )
            }
          />
          <Route
            path="/driver/*"
            element={user?.role === 'driver' ? <DriverMobileApp /> : <Navigate to={defaultRouteForUser()} replace />}
          />
          <Route
            path="/settings/branding"
            element={
              user?.role === 'tenant_admin' ? (
                <WorkspaceShell initialTab="branding" />
              ) : user?.role === 'super_admin' ? (
                <SuperAdminConsole initialTab="branding" />
              ) : (
                <Navigate to={defaultRouteForUser()} replace />
              )
            }
          />
          <Route
            path="/workspace/*"
            element={
              user && (user.role === 'tenant_admin' || user.role === 'mechanic') ? (
                <WorkspaceShell />
              ) : (
                <Navigate to={defaultRouteForUser()} replace />
              )
            }
          />
          <Route path="*" element={<Navigate to={defaultRouteForUser()} replace />} />
        </Routes>
      </BrowserRouter>
    </TenantThemeProvider>
  );
}

export default App;