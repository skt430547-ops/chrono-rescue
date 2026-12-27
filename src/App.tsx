import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RescueStoreProvider } from './hooks/useRescueStore';
import { ToastProvider } from './components/ToastProvider';
import { AppLayout } from './layouts/AppLayout';
import Hero from './components/Hero';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { ReportSosPage } from './pages/ReportSosPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { AiIntelligencePage } from './pages/AiIntelligencePage';
import { SettingsPage } from './pages/SettingsPage';
import { SosInboxPage } from './pages/SosInboxPage';

import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  return (
    <ErrorBoundary
      fallbackTitle="Chrono Rescue hit an unexpected error"
      fallbackDescription="Your saved local incident data is safe. Retry or reload the workspace to continue."
    >
      <RescueStoreProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Hero />} />
              <Route path="/overview" element={<Hero />} />
              <Route path="/dashboard" element={<CommandCenterPage />} />
              <Route path="/map" element={<CommandCenterPage />} />
              <Route element={<AppLayout />}>
                <Route path="/report-sos" element={<ReportSosPage />} />
                <Route path="/sos-inbox" element={<SosInboxPage />} />
                <Route path="/notifications" element={<Navigate to="/sos-inbox" replace />} />
                <Route path="/incidents" element={<IncidentsPage />} />
                <Route path="/resources" element={<ResourcesPage />} />
                <Route path="/ai-intelligence" element={<AiIntelligencePage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </RescueStoreProvider>
    </ErrorBoundary>
  );
}
