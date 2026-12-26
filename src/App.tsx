import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RescueStoreProvider } from './hooks/useRescueStore';
import { ToastProvider } from './components/ToastProvider';
import { AppLayout } from './layouts/AppLayout';
import { OverviewPage } from './pages/OverviewPage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { ReportSosPage } from './pages/ReportSosPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { AiIntelligencePage } from './pages/AiIntelligencePage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <RescueStoreProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/dashboard" element={<CommandCenterPage />} />
            <Route path="/map" element={<CommandCenterPage />} />
            <Route element={<AppLayout />}>
              <Route path="/report-sos" element={<ReportSosPage />} />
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
  );
}
