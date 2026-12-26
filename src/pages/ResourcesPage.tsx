import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { STAGING_IMAGE_PATH } from '../data/demoData';
import { computeResourceStatus, useRescueStore } from '../hooks/useRescueStore';
import { ReliefResource, ResourceCategory } from '../types/rescue';
import { ResourceStatusLabel } from '../components/SeverityLabel';
import { useToast } from '../components/ToastProvider';
import { formatRelativeTime } from '../utils/formatters';

const RESOURCE_CATEGORIES: Array<'All' | ResourceCategory> = [
  'All',
  'Food',
  'Drinking Water',
  'Medicines',
  'Rescue Equipment',
];

interface ResourceFormState {
  name: string;
  category: ResourceCategory;
  unit: string;
  availableQuantity: string;
  assignedQuantity: string;
  minThreshold: string;
  warehouse: string;
  notes: string;
}

const EMPTY_FORM: ResourceFormState = {
  name: '',
  category: 'Food',
  unit: 'kits',
  availableQuantity: '100',
  assignedQuantity: '0',
  minThreshold: '40',
  warehouse: 'Hangar B Staging',
  notes: '',
};

export const ResourcesPage: React.FC = () => {
  const { resources, addResource, updateResource, deleteResource } = useRescueStore();
  const { showToast } = useToast();

  const [categoryTab, setCategoryTab] = useState<'All' | ResourceCategory>('All');
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ResourceFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resources.filter((res) => {
      if (categoryTab !== 'All' && res.category !== categoryTab) return false;
      if (!q) return true;
      return (
        res.name.toLowerCase().includes(q) ||
        res.warehouse.toLowerCase().includes(q) ||
        res.id.toLowerCase().includes(q)
      );
    });
  }, [resources, categoryTab, query]);

  const summary = useMemo(() => {
    const adequate = resources.filter((r) => computeResourceStatus(r.availableQuantity, r.minThreshold) === 'adequate').length;
    const lowStock = resources.filter((r) => computeResourceStatus(r.availableQuantity, r.minThreshold) === 'low_stock').length;
    const critical = resources.filter((r) => {
      const st = computeResourceStatus(r.availableQuantity, r.minThreshold);
      return st === 'critical' || st === 'depleted';
    }).length;
    return { total: resources.length, adequate, lowStock, critical };
  }, [resources]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (res: ReliefResource) => {
    setEditingId(res.id);
    setForm({
      name: res.name,
      category: res.category,
      unit: res.unit,
      availableQuantity: String(res.availableQuantity),
      assignedQuantity: String(res.assignedQuantity),
      minThreshold: String(res.minThreshold),
      warehouse: res.warehouse,
      notes: res.notes ?? '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const avail = Number(form.availableQuantity);
    const assigned = Number(form.assignedQuantity);
    const minT = Number(form.minThreshold);

    if (form.name.trim().length < 2) {
      setFormError('Resource name is required.');
      return;
    }
    if (form.unit.trim().length < 1 || form.warehouse.trim().length < 2) {
      setFormError('Unit and depot location are required.');
      return;
    }
    if (Number.isNaN(avail) || avail < 0 || Number.isNaN(assigned) || assigned < 0 || Number.isNaN(minT) || minT < 0) {
      setFormError('Quantities must be zero or positive numbers.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      category: form.category,
      unit: form.unit.trim(),
      availableQuantity: Math.round(avail),
      assignedQuantity: Math.round(assigned),
      minThreshold: Math.round(minT),
      warehouse: form.warehouse.trim(),
      notes: form.notes.trim() || undefined,
    };

    if (editingId) {
      updateResource(editingId, payload);
      showToast(`Updated ${payload.name}.`, 'success');
    } else {
      addResource(payload);
      showToast(`Added ${payload.name} to inventory.`, 'success');
    }
    setModalOpen(false);
  };

  const quickAdjust = (res: ReliefResource, deltaAvailable: number) => {
    const nextAvail = Math.max(0, res.availableQuantity + deltaAvailable);
    const actualDelta = nextAvail - res.availableQuantity;
    const nextAssigned = Math.max(0, res.assignedQuantity - actualDelta);
    updateResource(res.id, { availableQuantity: nextAvail, assignedQuantity: nextAssigned });
  };

  return (
    <div className="space-y-6">
      {/* Top staging overview banner */}
      <div className="grid overflow-hidden rounded-xl border border-[#1F304A] bg-[#111C2E] lg:grid-cols-3">
        <div className="relative min-h-[160px] lg:min-h-0">
          {!imgFailed ? (
            <img
              src={STAGING_IMAGE_PATH}
              alt="Disaster relief supply pallets inside staging hangar"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full bg-[linear-gradient(135deg,#17253b,#080f1c)]" />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#111C2E]/85 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#111C2E]" />
        </div>
        <div className="flex flex-col justify-between gap-4 p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">Relief Inventory & Staging</h2>
              <p className="mt-1 text-sm text-slate-400">
                Track food, drinking water, medical reserves, and field equipment across demo depots.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Resource
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-[#1F304A] pt-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-slate-400">Line Items</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-white">{summary.total}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Adequate</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-green-400">{summary.adequate}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Low Stock</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-orange-400">{summary.lowStock}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Critical / Depleted</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-red-400">{summary.critical}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Category tabs & search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#1F304A] bg-[#111C2E] p-1">
          {RESOURCE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryTab(cat)}
              className={`min-h-[34px] whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors ${
                categoryTab === cat
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search resource or depot..."
            aria-label="Search resources"
            className="min-h-[40px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] pr-3 pl-9 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Inventory Table */}
      <div className="overflow-hidden rounded-xl border border-[#1F304A] bg-[#111C2E]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F304A] text-xs font-medium text-slate-400">
                <th className="px-5 py-3">Item</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Staging Depot</th>
                <th className="px-4 py-3 text-right">Available</th>
                <th className="px-4 py-3 text-right">Assigned</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Quick Dispatch</th>
                <th className="px-5 py-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F304A]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-400">
                    No resources match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((res) => {
                  const status = computeResourceStatus(res.availableQuantity, res.minThreshold);
                  const step = res.availableQuantity + res.assignedQuantity > 50 ? 10 : 1;
                  return (
                    <tr key={res.id} className="transition-colors hover:bg-[#152238]">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-100">{res.name}</p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          <span className="font-mono">{res.id}</span> · Updated {formatRelativeTime(res.lastUpdated)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-300">{res.category}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-300">{res.warehouse}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-sm font-semibold tabular-nums text-white">
                        {res.availableQuantity.toLocaleString()}{' '}
                        <span className="text-xs font-normal text-slate-400">{res.unit}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-sm tabular-nums text-slate-300">
                        {res.assignedQuantity.toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <ResourceStatusLabel status={status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => quickAdjust(res, -step)}
                            disabled={res.availableQuantity === 0}
                            className="rounded border border-[#1F304A] bg-[#080F1C] px-2 py-1 font-mono text-xs text-slate-200 hover:bg-[#17253B] disabled:opacity-40"
                            title={`Assign ${step} ${res.unit}`}
                          >
                            Assign {step}
                          </button>
                          <button
                            type="button"
                            onClick={() => quickAdjust(res, step)}
                            disabled={res.assignedQuantity === 0}
                            className="rounded border border-[#1F304A] bg-[#080F1C] px-2 py-1 font-mono text-xs text-slate-300 hover:bg-[#17253B] disabled:opacity-40"
                            title={`Return ${step} ${res.unit}`}
                          >
                            +{step}
                          </button>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(res)}
                            aria-label={`Edit ${res.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-300 hover:bg-[#17253B] hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteResource(res.id);
                              showToast(`Removed ${res.name}.`, 'info');
                            }}
                            aria-label={`Delete ${res.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Resource Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'Edit resource' : 'Add resource'}
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-xl border border-[#1F304A] bg-[#0C1526] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#1F304A] pb-4">
              <h3 className="font-display text-lg font-semibold text-white">
                {editingId ? 'Update Relief Resource' : 'Add Relief Resource'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-[#17253B] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="res-name" className="block text-xs font-medium text-slate-300">
                  Resource Name
                </label>
                <input
                  id="res-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Solar Lantern Kits"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="res-cat" className="block text-xs font-medium text-slate-300">
                  Category
                </label>
                <select
                  id="res-cat"
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as ResourceCategory }))}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  {RESOURCE_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="res-unit" className="block text-xs font-medium text-slate-300">
                  Unit Label
                </label>
                <input
                  id="res-unit"
                  type="text"
                  value={form.unit}
                  onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                  placeholder="kits, jugs, sets"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="res-avail" className="block text-xs font-medium text-slate-300">
                  Available Quantity
                </label>
                <input
                  id="res-avail"
                  type="number"
                  min={0}
                  value={form.availableQuantity}
                  onChange={(e) => setForm((p) => ({ ...p, availableQuantity: e.target.value }))}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 font-mono text-sm tabular-nums text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="res-assign" className="block text-xs font-medium text-slate-300">
                  Assigned Quantity
                </label>
                <input
                  id="res-assign"
                  type="number"
                  min={0}
                  value={form.assignedQuantity}
                  onChange={(e) => setForm((p) => ({ ...p, assignedQuantity: e.target.value }))}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 font-mono text-sm tabular-nums text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="res-min" className="block text-xs font-medium text-slate-300">
                  Low-Stock Threshold
                </label>
                <input
                  id="res-min"
                  type="number"
                  min={0}
                  value={form.minThreshold}
                  onChange={(e) => setForm((p) => ({ ...p, minThreshold: e.target.value }))}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 font-mono text-sm tabular-nums text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="res-depot" className="block text-xs font-medium text-slate-300">
                  Staging Depot
                </label>
                <input
                  id="res-depot"
                  type="text"
                  value={form.warehouse}
                  onChange={(e) => setForm((p) => ({ ...p, warehouse: e.target.value }))}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {formError && <p className="mt-3 text-xs text-red-400">{formError}</p>}

            <div className="mt-6 flex justify-end gap-3 border-t border-[#1F304A] pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] rounded-lg border border-[#1F304A] px-4 text-sm font-medium text-slate-300 hover:bg-[#17253B]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-500"
              >
                {editingId ? 'Save Update' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
