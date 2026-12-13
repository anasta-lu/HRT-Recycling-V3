import React, { useMemo, useState } from 'react';
import { Building2, Plus, ArrowLeftRight, FileSpreadsheet, X } from 'lucide-react';
import {
  Asset,
  formatMoney,
  formatWeight,
  Order,
  Organization,
  Warehouse,
  WarehouseStatus,
} from '../types/erp';
import { createWarehouse, updateAsset } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';

interface Props {
  uid: string;
  organization: Organization;
  warehouses: Warehouse[];
  orders: Order[];
  assets: Asset[];
  onRefresh: () => Promise<void>;
}

export function WarehousesView({
  uid,
  organization,
  warehouses,
  orders,
  assets,
  onRefresh,
}: Props) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // New warehouse form
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('NSW');
  const [address, setAddress] = useState('');
  const [managerName, setManagerName] = useState('');
  const [capacityPallets, setCapacityPallets] = useState(400);
  const [status, setStatus] = useState<WarehouseStatus>('Active');

  // Stock transfer form
  const [transferAssetId, setTransferAssetId] = useState(assets[0]?.id || '');
  const [targetWhCode, setTargetWhCode] = useState(warehouses[0]?.code || '');
  const [targetBin, setTargetBin] = useState('RCV-01');

  const warehouseMetrics = useMemo(() => {
    return warehouses.map((wh) => {
      const whAssets = assets.filter(
        (a) =>
          a.warehouseCode === wh.code ||
          a.binLocation.toUpperCase().startsWith(wh.code.split('-')[0])
      );
      const whOrders = orders.filter((o) =>
        o.facilityLocation.toUpperCase().includes(wh.code) ||
        o.facilityLocation.toLowerCase().includes(wh.name.toLowerCase())
      );
      const totalWeight = whAssets.reduce((sum, a) => sum + (a.weightLbs || 0), 0);
      const totalVal = whAssets.reduce(
        (sum, a) => sum + (a.soldPrice > 0 ? a.soldPrice : a.estimatedValue || 0),
        0
      );
      return { wh, assetCount: whAssets.length, orderCount: whOrders.length, totalWeight, totalVal };
    });
  }, [warehouses, assets, orders]);

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createWarehouse(uid, {
        code,
        name,
        city,
        state,
        address,
        managerName,
        capacityPallets,
        status,
      });
      await onRefresh();
      setShowAddModal(false);
      setCode('');
      setName('');
      setCity('');
      setAddress('');
      setManagerName('');
    } finally {
      setSaving(false);
    }
  };

  const handleTransferStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferAssetId || !targetWhCode) return;
    setSaving(true);
    try {
      await updateAsset(transferAssetId, {
        warehouseCode: targetWhCode,
        binLocation: targetBin.toUpperCase(),
      });
      await onRefresh();
      setShowTransferModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    exportToExcel(
      warehouseMetrics.map((m) => ({
        'Warehouse Code': m.wh.code,
        'Facility Name': m.wh.name,
        City: m.wh.city,
        State: m.wh.state,
        Address: m.wh.address,
        'Site Manager': m.wh.managerName,
        'Pallet Capacity': m.wh.capacityPallets,
        Status: m.wh.status,
        'Active Orders': m.orderCount,
        'Serialized Assets': m.assetCount,
        [`Total Weight (${organization.weightUnit})`]:
          organization.weightUnit === 'kg'
            ? Number((m.totalWeight * 0.453592).toFixed(1))
            : m.totalWeight,
        [`Inventory Value (${organization.currency})`]: m.totalVal,
      })),
      'Warehouses',
      `${organization.workspaceCode.toLowerCase()}-warehouses.xlsx`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            {warehouses.length} regional facilities configured across your processing network.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={warehouses.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={assets.length === 0 || warehouses.length < 2}
            onClick={() => {
              setTransferAssetId(assets[0]?.id || '');
              setTargetWhCode(warehouses[0]?.code || '');
              setTargetBin(`${warehouses[0]?.code.split('-')[0] || 'WH'}-A01`);
              setShowTransferModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Inter-Warehouse Transfer
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Warehouse
          </button>
        </div>
      </div>

      {warehouses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <Building2 className="w-7 h-7 text-slate-400 mx-auto mb-2.5" />
          <p className="text-sm font-semibold text-slate-800">No multi-warehouse depots configured yet</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Add your regional hubs (e.g., SYD-01 Sydney, MEL-02 Melbourne, BNE-03 Brisbane) to track stock, orders, and dimensional financials per facility.
          </p>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
          >
            Add First Warehouse
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {warehouseMetrics.map(({ wh, assetCount, orderCount, totalWeight, totalVal }) => (
            <div
              key={wh.id}
              className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-[#4B3862]">{wh.code}</div>
                    <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                      {wh.name}
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      wh.status === 'Active'
                        ? 'text-emerald-700'
                        : wh.status === 'Maintenance'
                        ? 'text-amber-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {wh.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  {wh.city}, {wh.state}
                  {wh.address ? ` · ${wh.address}` : ''}
                </p>
                {wh.managerName && (
                  <p className="text-xs text-slate-600 mt-1">
                    Site Manager: <span className="font-medium text-slate-900">{wh.managerName}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 text-xs">
                <div>
                  <div className="text-slate-500">Serialized Units</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
                    {assetCount}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Assigned Orders</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
                    {orderCount}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">On-Site Weight</div>
                  <div className="font-mono tabular-nums font-semibold text-slate-800 mt-0.5">
                    {formatWeight(totalWeight, organization.weightUnit)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Stock Valuation</div>
                  <div className="font-mono tabular-nums font-semibold text-slate-800 mt-0.5">
                    {formatMoney(totalVal, organization.currency)}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Capacity: {wh.capacityPallets} pallets</span>
                <span>AS/NZS 5377 Ready</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Warehouse Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">Add Regional Warehouse</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateWarehouse} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={16}
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                    }
                    placeholder="PER-04"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Facility Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Perth Western Intake Hub"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Welshpool"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    State / Region *
                  </label>
                  <input
                    type="text"
                    required
                    value={state}
                    onChange={(e) => setState(e.target.value.toUpperCase())}
                    placeholder="WA, NSW, VIC, QLD..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Street Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="88 Kewdale Rd, Welshpool WA 6106"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Manager</label>
                  <input
                    type="text"
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pallets</label>
                  <input
                    type="number"
                    min={0}
                    value={capacityPallets}
                    onChange={(e) => setCapacityPallets(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as WarehouseStatus)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="Active">Active</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Create Warehouse'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inter-Warehouse Stock Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Inter-Warehouse Asset Transfer
              </h3>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleTransferStock} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Serialized Asset
                </label>
                <select
                  value={transferAssetId}
                  onChange={(e) => setTransferAssetId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.assetTag} — {a.manufacturer} {a.model} (Current: {a.warehouseCode || 'HQ'} / {a.binLocation})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Destination Warehouse
                  </label>
                  <select
                    value={targetWhCode}
                    onChange={(e) => setTargetWhCode(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.code}>
                        {w.code} — {w.city} ({w.state})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Destination Bin *
                  </label>
                  <input
                    type="text"
                    required
                    value={targetBin}
                    onChange={(e) => setTargetBin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                >
                  {saving ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
