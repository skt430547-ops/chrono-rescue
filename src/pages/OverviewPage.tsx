import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Brain, Map, Package, Radio } from 'lucide-react';
import ResponsiveHeroBanner from '../components/ui/responsive-hero-banner';
import { computeResourceStatus, useRescueStore } from '../hooks/useRescueStore';

export const OverviewPage: React.FC = () => {
  const { incidents, resources } = useRescueStore();

  const totalReports = incidents.length;
  const activeCount = incidents.filter((i) => i.status !== 'resolved').length;
  const criticalCount = incidents.filter(
    (i) => i.severity === 'critical' && i.status !== 'resolved'
  ).length;
  const lowOrDepletedResources = resources.filter((r) => {
    const st = computeResourceStatus(r.availableQuantity, r.minThreshold);
    return st !== 'adequate';
  }).length;

  const modules = [
    {
      title: 'Live Disaster Map',
      description:
        'Full-screen Kolkata command center with severity-coded Leaflet markers, responder pins, heatmap, and blocked road overlays.',
      to: '/map',
      icon: Map,
    },
    {
      title: 'Citizen SOS Reporting',
      description:
        'Submit emergencies using browser Geolocation coordinates or manual latitude and longitude entry.',
      to: '/report-sos',
      icon: Radio,
    },
    {
      title: 'Relief Resource Tracking',
      description:
        'Monitor food, drinking water, medicines, and rescue equipment stock across staging depots.',
      to: '/resources',
      icon: Package,
    },
    {
      title: 'AI Triage & Duplicates',
      description:
        'Analyze incident narratives locally for severity classification, risk score, and missing intake fields.',
      to: '/ai-intelligence',
      icon: Brain,
    },
  ];

  return (
    <div className="min-h-screen w-full bg-[#050B16] text-[#E8EEF7]">
      <ResponsiveHeroBanner
        brandName="CHRONO RESCUE"
        badgeLabel="New"
        badgeText="Full-Screen Emergency Command Center · Kolkata Live Demo"
        title="Emergency Command Center"
        titleLine2="When Every Minute Counts"
        description="Monitor citizen SOS calls, inspect live OpenStreetMap corridors, run transparent AI triage, assign operator desks, and coordinate relief resources from one dark command-center workspace."
        primaryButtonText="Open Command Center"
        primaryButtonHref="/dashboard"
        secondaryButtonText="Report Emergency"
        secondaryButtonHref="/report-sos"
        ctaButtonText="Report SOS"
        ctaButtonHref="/report-sos"
        partnersTitle="Integrated Emergency Operations Modules"
        navLinks={[
          { label: 'Command Center', href: '/dashboard', isActive: true },
          { label: 'Live Map', href: '/map' },
          { label: 'Incidents', href: '/incidents' },
          { label: 'Resources', href: '/resources' },
          { label: 'AI Intelligence', href: '/ai-intelligence' },
        ]}
        partners={[
          { name: 'OpenStreetMap', href: '/map' },
          { name: 'Leaflet Layers', href: '/map' },
          { name: 'Rule-Based Triage', href: '/ai-intelligence' },
          { name: 'Browser Geolocation', href: '/report-sos' },
          { name: 'Local Demo Store', href: '/settings' },
        ]}
      />

      <section className="mx-auto w-full max-w-7xl px-6 pb-20 pt-8 lg:px-8">
        {/* Compact ECC KPI Strip */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#1D2B40] bg-[#1D2B40] lg:grid-cols-4">
          <div className="bg-[#0B1423] p-5">
            <p className="font-mono text-[10px] tracking-wider text-[#8292A8]">TOTAL REPORTS</p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#E8EEF7]">
              {totalReports}
            </p>
          </div>
          <div className="bg-[#0B1423] p-5">
            <p className="font-mono text-[10px] tracking-wider text-[#8292A8]">ACTIVE INCIDENTS</p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#16C7F4]">
              {activeCount}
            </p>
          </div>
          <div className="bg-[#0B1423] p-5">
            <p className="font-mono text-[10px] tracking-wider text-[#8292A8]">OPEN CRITICAL</p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#FF4545]">
              {criticalCount}
            </p>
          </div>
          <div className="bg-[#0B1423] p-5">
            <p className="font-mono text-[10px] tracking-wider text-[#8292A8]">SUPPLY ALERTS</p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#FF9B42]">
              {lowOrDepletedResources}
            </p>
          </div>
        </div>

        {/* Core Capabilities Grid */}
        <div className="mt-12">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#E8EEF7]">
                Operations Modules
              </h2>
              <p className="mt-1 text-xs text-[#8292A8]">
                Dark command-center interface running locally in your browser with simulated demo data.
              </p>
            </div>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs font-medium text-[#16C7F4] transition-colors hover:text-[#58DAF9]"
            >
              <span>Enter Command Center</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {modules.map(({ title, description, to, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="group flex flex-col justify-between rounded-lg border border-[#1D2B40] bg-[#0B1423] p-5 transition-colors duration-150 hover:border-[#16C7F4]/50 hover:bg-[#111D30]"
              >
                <div>
                  <div className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#1D2B40] bg-[#111D30]">
                    <Icon className="h-4 w-4 text-[#16C7F4]" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 font-display text-sm font-semibold text-[#E8EEF7]">
                    {title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#8292A8]">{description}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#16C7F4] group-hover:text-[#58DAF9]">
                  <span>Open module</span>
                  <ArrowRight
                    className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ))}
          </div>
        </div>

        <footer className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-[#1D2B40] pt-6 font-mono text-[11px] text-[#8292A8] sm:flex-row sm:items-center">
          <p>CHRONO RESCUE · Prototype using simulated demo data stored in localStorage.</p>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/dashboard" className="hover:text-[#E8EEF7]">
              Command Center
            </Link>
            <Link to="/incidents" className="hover:text-[#E8EEF7]">
              Incidents
            </Link>
            <Link to="/settings" className="hover:text-[#E8EEF7]">
              Settings
            </Link>
          </div>
        </footer>
      </section>
    </div>
  );
};
