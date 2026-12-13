import React, { useMemo, useState } from 'react';
import {
  Download,
  Search,
  MoveRight,
  Trash2,
  X,
  Scale,
  Plus,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react';
import {
  ASSET_CATEGORIES,
  ASSET_DISPOSITIONS,
  ASSET_GRADES,
  Asset,
  AssetCategory,
  AssetDisposition,
  AssetGrade,
  CONTROLLED_MASTER_ITEMS,
  formatMoney,
  formatWeight,
  getOrderDirection,
  Order,
  Organization,
  Warehouse,
} from '../types/erp';
import { deleteAsset, updateAsset } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';
import {
  getMassBalanceBatches,
  MassBalanceFraction,
  parseAssetTareAndException,
  saveMassBalanceBatch,
} from '../lib/workflowConfig';

interface Props {
  uid?: string;
  organization: Organization;
  warehouses?: Warehouse[];
  orders?: Order[];
  assets: Asset[];
  onRefresh: () => Promise<void>;
  onGoToReceiving: () => void;
}

export function InventoryView({
  uid = 'default',
  organization,
  warehouses = [],
  orders = [],
  assets,
  onRefresh,
  onGoToReceiving,
}: Props) {
  const [activeTab, setActiveTab] = useState<'stock' | 'mass-balance'>('stock');
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AssetCategory>('ALL');
  const [dispositionFilter, setDispositionFilter] = useState<'ALL' | AssetDisposition>('ALL');
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [editWarehouse, setEditWarehouse] = useState('');
  const [editBin, setEditBin] = useState('');
  const [editGrade, setEditGrade] = useState<AssetGrade>('Grade A');
  const [editDisposition, setEditDisposition] = useState<AssetDisposition>('In Stock');
  const [editEstValue, setEditEstValue] = useState(0);
  const [saving, setSaving] = useState(false);

  // Stage 4: Mass-Balance Demanufacturing Yield State
  const inboundOrders = useMemo(
    () => orders.filter((o) => getOrderDirection(o.orderNumber) === 'Inbound'),
    [orders]
  );
  const outboundOrders = useMemo(
    () => orders.filter((o) => getOrderDirection(o.orderNumber) === 'Outbound'),
    [orders]
  );
  const [selectedBatchOrderId, setSelectedBatchOrderId] = useState<string>(
    inboundOrders[0]?.id || ''
  );
  const [batchVersion, setBatchVersion] = useState(0);

  // Add Fraction form
  const [newSkuCode, setNewSkuCode] = useState('MAT-MET-STEEL');
  const [newWeightKg, setNewWeightKg] = useState(25);
  const [newOutOrder, setNewOutOrder] = useState(outboundOrders[0]?.orderNumber || 'OUT-15290');
  const [newVendorName, setNewVendorName] = useState('InfraBuild Recycling Pty Ltd');
  const [newDocket, setNewDocket] = useState('');

  const allBatches = useMemo(
    () => getMassBalanceBatches(uid, orders, assets),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uid, orders, assets, batchVersion]
  );

  const activeBatchOrder =
    inboundOrders.find((o) => o.id === selectedBatchOrderId) || inboundOrders[0] || null;
  const activeBatch = activeBatchOrder ? allBatches[activeBatchOrder.id] || null : null;

  const batchMetrics = useMemo(() => {
    if (!activeBatch) return null;
    const totalOutKg =
      Math.round(activeBatch.fractions.reduce((s, f) => s + f.outputWeightKg, 0) * 10) / 10;
    const lossKg = Math.round((activeBatch.inboundNetKg - totalOutKg) * 10) / 10;
    const recoveryPct =
      activeBatch.inboundNetKg > 0
        ? Math.round((totalOutKg / activeBatch.inboundNetKg) * 1000) / 10
        : 0;
    const lossPct =
      activeBatch.inboundNetKg > 0
        ? Math.round((lossKg / activeBatch.inboundNetKg) * 1000) / 10
        : 0;
    const status =
      totalOutKg > activeBatch.inboundNetKg * 1.02
        ? 'Over-Allocated'
        : Math.abs(lossPct) <= 5
        ? 'Balanced (AS/NZS 5377 Pass)'
        : 'Variance Review (>5%)';
    return { totalOutKg, lossKg, recoveryPct, lossPct, status };
  }, [activeBatch]);

  const handleAddFraction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch || newWeightKg <= 0) return;
    const sku =
      CONTROLLED_MASTER_ITEMS.find((i) => i.skuCode === newSkuCode) || CONTROLLED_MASTER_ITEMS[0];
    const nextFraction: MassBalanceFraction = {
      id: `frac_${Date.now().toString(36)}`,
      skuCode: sku.skuCode,
      materialName: sku.itemName,
      groupCode: sku.groupCode,
      outputWeightKg: Number(newWeightKg),
      outboundOrderNumber: newOutOrder || 'OUT-15290',
      downstreamVendorName: newVendorName.trim() || 'Approved Downstream Processor',
      weighbridgeDocket: newDocket.trim() || `WB-${Date.now().toString().slice(-5)}`,
    };
    saveMassBalanceBatch(uid, {
      ...activeBatch,
      fractions: [...activeBatch.fractions, nextFraction],
    });
    setBatchVersion((v) => v + 1);
    setNewDocket('');
  };

  const handleRemoveFraction = (fractionId: string) => {
    if (!activeBatch) return;
    saveMassBalanceBatch(uid, {
      ...activeBatch,
      fractions: activeBatch.fractions.filter((f) => f.id !== fractionId),
    });
    setBatchVersion((v) => v + 1);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (warehouseFilter !== 'ALL' && (a.warehouseCode || 'UNASSIGNED') !== warehouseFilter)
        return false;
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (dispositionFilter !== 'ALL' && a.disposition !== dispositionFilter) return false;
      if (!q) return true;
      return (
        a.assetTag.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        a.manufacturer.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q) ||
        (a.warehouseCode || '').toLowerCase().includes(q) ||
        a.binLocation.toLowerCase().includes(q) ||
        a.orderNumber.toLowerCase().includes(q) ||
        a.clientName.toLowerCase().includes(q)
      );
    });
  }, [assets, search, warehouseFilter, categoryFilter, dispositionFilter]);

  const openEdit = (asset: Asset) => {
    setEditingAsset(asset);
    setEditWarehouse(asset.warehouseCode || warehouses[0]?.code || '');
    setEditBin(asset.binLocation);
    setEditGrade(asset.grade);
    setEditDisposition(asset.disposition);
    setEditEstValue(asset.estimatedValue);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    setSaving(true);
    try {
      await updateAsset(editingAsset.id, {
        warehouseCode: editWarehouse.toUpperCase(),
        binLocation: editBin.toUpperCase(),
        grade: editGrade,
        disposition: editDisposition,
        estimatedValue: editEstValue,
      });
      await onRefresh();
      setEditingAsset(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await deleteAsset(id);
      await onRefresh();
      setEditingAsset(null);
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((a) => {
      const parsed = parseAssetTareAndException(a);
      return {
        'Asset Tag': a.assetTag,
        'Serial Number': a.serialNumber,
        'Order #': a.orderNumber,
        Client: a.clientName,
        Warehouse: a.warehouseCode || '—',
        Bin: a.binLocation,
        Category: a.category,
        Manufacturer: a.manufacturer,
        Model: a.model,
        'Gross (kg)': parsed.grossKg ?? '—',
        'Tare (kg)': parsed.tareKg ?? '—',
        'Net (kg)': parsed.netKg,
        Exception: parsed.exceptionType || 'None',
        Grade: a.grade,
        Disposition: a.disposition,
        'Wipe Status': a.wipeStatus,
        'Certificate ID': a.certificateId,
        [`Est Value (${organization.currency})`]: a.estimatedValue,
        [`Sold Price (${organization.currency})`]: a.soldPrice,
      };
    });
    exportToExcel(
      rows,
      'Serialized Inventory',
      `${organization.workspaceCode}_Serialized_Inventory`
    );
  };

  return (
    <div className="space-y-5">
      {/* Mode Switcher: Serialized Stock vs Demanufacturing Mass-Balance Yield */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('stock')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'stock'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Serialized Stock &amp; Tare Ledger ({assets.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mass-balance')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'mass-balance'
                ? 'bg-white text-[#4B3862] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            Demanufacturing &amp; Mass-Balance Yield ({inboundOrders.length} IN- Lots)
          </button>
        </div>

        {activeTab === 'stock' ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={onGoToReceiving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap shrink-0"
            >
              Scan New Asset
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!activeBatch}
            onClick={() => {
              if (!activeBatch || !batchMetrics) return;
              exportToExcel(
                activeBatch.fractions.map((f) => ({
                  'Inbound Order': activeBatch.orderNumber,
                  'Inbound Net (kg)': activeBatch.inboundNetKg,
                  'Output SKU': f.skuCode,
                  'Controlled Material Fraction': f.materialName,
                  'Material Group': f.groupCode,
                  'Output Weight (kg)': f.outputWeightKg,
                  'Yield %':
                    activeBatch.inboundNetKg > 0
                      ? `${((f.outputWeightKg / activeBatch.inboundNetKg) * 100).toFixed(1)}%`
                      : '0%',
                  'Outbound Order #': f.outboundOrderNumber,
                  'Downstream Recycler': f.downstreamVendorName,
                  'Weighbridge Docket': f.weighbridgeDocket,
                  'Batch Tie-Out Status': batchMetrics.status,
                })),
                'Mass Balance Yield',
                `${organization.workspaceCode}_MassBalance_${activeBatch.orderNumber}`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Mass Balance (.xlsx)
          </button>
        )}
      </div>

      {activeTab === 'mass-balance' ? (
        <div className="space-y-5">
          {/* Inbound Lot Selector + Tie-Out Summary */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#4B3862]">
                  Stage 4 · AS/NZS 5377 Demanufacturing &amp; Commodity Yield Tie-Out
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reconcile each inbound lot’s Net Weight (kg) against recovered outbound commodity fractions (Ferrous, Aluminium, Copper, PCBs, Plastics, Batteries) and process moisture/dust loss %.
                </p>
              </div>
              <div className="min-w-[260px]">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Select Inbound Processing Lot (IN-)
                </label>
                <select
                  value={activeBatchOrder?.id || ''}
                  onChange={(e) => setSelectedBatchOrderId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                >
                  {inboundOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.clientName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeBatch && batchMetrics ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border border-slate-200 rounded-md bg-slate-50/50">
                  <div className="p-4">
                    <p className="text-[11px] text-slate-500">Inbound Net Weight</p>
                    <p className="font-mono tabular-nums text-xl font-bold text-slate-900 mt-1">
                      {activeBatch.inboundNetKg.toFixed(1)} kg
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Order {activeBatch.orderNumber}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-[11px] text-slate-500">Recovered Commodity Output</p>
                    <p className="font-mono tabular-nums text-xl font-bold text-emerald-700 mt-1">
                      {batchMetrics.totalOutKg.toFixed(1)} kg
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {batchMetrics.recoveryPct.toFixed(1)}% material recovery yield
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-[11px] text-slate-500">Process Loss / Unallocated</p>
                    <p
                      className={`font-mono tabular-nums text-xl font-bold mt-1 ${
                        Math.abs(batchMetrics.lossPct) <= 5 ? 'text-slate-900' : 'text-amber-700'
                      }`}
                    >
                      {batchMetrics.lossKg.toFixed(1)} kg ({batchMetrics.lossPct.toFixed(1)}%)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Dust, moisture &amp; shred loss</p>
                  </div>
                  <div className="p-4">
                    <p className="text-[11px] text-slate-500">Mass-Balance Audit Gate</p>
                    <div
                      className={`inline-flex items-center gap-1.5 text-sm font-bold mt-1.5 ${
                        batchMetrics.status.includes('Pass')
                          ? 'text-emerald-700'
                          : batchMetrics.status === 'Over-Allocated'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {batchMetrics.status.includes('Pass') ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                      {batchMetrics.status}
                    </div>
                  </div>
                </div>

                {/* Output Fractions Table */}
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Controlled Output Fraction</th>
                        <th className="py-2.5 px-4">Outbound Order</th>
                        <th className="py-2.5 px-4">Downstream Recycler</th>
                        <th className="py-2.5 px-4">Weighbridge Docket</th>
                        <th className="py-2.5 px-4 text-right">Output (kg)</th>
                        <th className="py-2.5 px-4 text-right">Yield %</th>
                        <th className="py-2.5 px-4 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeBatch.fractions.map((f) => (
                        <tr key={f.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{f.materialName}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {f.skuCode} · {f.groupCode}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono font-semibold text-sky-700">
                            {f.outboundOrderNumber}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700">{f.downstreamVendorName}</td>
                          <td className="py-2.5 px-4 font-mono text-slate-600">
                            {f.weighbridgeDocket}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {f.outputWeightKg.toFixed(1)} kg
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                            {activeBatch.inboundNetKg > 0
                              ? `${((f.outputWeightKg / activeBatch.inboundNetKg) * 100).toFixed(1)}%`
                              : '0.0%'}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveFraction(f.id)}
                              className="text-slate-400 hover:text-red-700 cursor-pointer"
                              aria-label="Remove fraction"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Add Output Fraction Form */}
                <form
                  onSubmit={handleAddFraction}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
                >
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Controlled Commodity Fraction *
                    </label>
                    <select
                      value={newSkuCode}
                      onChange={(e) => setNewSkuCode(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {CONTROLLED_MASTER_ITEMS.map((item) => (
                        <option key={item.skuCode} value={item.skuCode}>
                          {item.skuCode} — {item.itemName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Output Weight (kg) *
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0.1}
                      required
                      value={newWeightKg}
                      onChange={(e) => setNewWeightKg(Number(e.target.value))}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Outbound Order #
                    </label>
                    <input
                      type="text"
                      value={newOutOrder}
                      onChange={(e) => setNewOutOrder(e.target.value.toUpperCase())}
                      placeholder="OUT-15290"
                      className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Downstream Recycler
                    </label>
                    <input
                      type="text"
                      value={newVendorName}
                      onChange={(e) => setNewVendorName(e.target.value)}
                      placeholder="InfraBuild Recycling"
                      className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Output
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                Receive physical material lots against an Inbound (IN-) order first to run Mass-Balance yield reconciliation.
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Filters Toolbar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tag, serial, bin, model, order..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
              />
            </div>

            {warehouses.length > 0 && (
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
              >
                <option value="ALL">All Warehouses</option>
                {warehouses.map((wh) => (
                  <option key={wh.id} value={wh.code}>
                    {wh.code} · {wh.city}
                  </option>
                ))}
              </select>
            )}

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | AssetCategory)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="ALL">All Categories</option>
              {ASSET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={dispositionFilter}
              onChange={(e) => setDispositionFilter(e.target.value as 'ALL' | AssetDisposition)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="ALL">All Dispositions</option>
              {ASSET_DISPOSITIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Serialized Inventory Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-sm font-semibold text-slate-800">
                  {assets.length === 0
                    ? 'Warehouse inventory is empty'
                    : 'No assets match your filters'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Scan incoming client equipment in the Dock Receiving Workbench to populate serialized stock.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-5">Asset Tag / S/N</th>
                      <th className="py-2.5 px-4">Controlled Material &amp; Specs</th>
                      <th className="py-2.5 px-4">Order / Client</th>
                      <th className="py-2.5 px-4">Bin</th>
                      <th className="py-2.5 px-4">Grade</th>
                      <th className="py-2.5 px-4">Wipe Status</th>
                      <th className="py-2.5 px-4">Disposition</th>
                      <th className="py-2.5 px-4 text-right">Gross / Tare / Net</th>
                      <th className="py-2.5 px-5 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filtered.map((a) => {
                      const parsed = parseAssetTareAndException(a);
                      return (
                        <tr
                          key={a.id}
                          onClick={() => openEdit(a)}
                          className="hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-5 whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              {a.assetTag}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {a.serialNumber}
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-[260px]">
                            <div className="font-medium text-slate-900 truncate">
                              {a.model}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {a.manufacturer}
                              {parsed.exceptionType ? ` · [${parsed.exceptionType}]` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono text-slate-800">{a.orderNumber}</div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[150px]">
                              {a.clientName}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              {a.warehouseCode || 'HQ'}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {a.binLocation}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{a.grade}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                a.wipeStatus === 'Passed'
                                  ? 'text-emerald-700'
                                  : a.wipeStatus === 'Failed'
                                  ? 'text-red-700'
                                  : a.wipeStatus === 'Pending' || a.wipeStatus === 'In Progress'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {a.wipeStatus}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                            {a.disposition}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            <div>{formatWeight(a.weightLbs, organization.weightUnit)}</div>
                            {parsed.grossKg !== null && (
                              <div className="text-[10px] text-slate-400">
                                G:{parsed.grossKg} T:{parsed.tareKg}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMoney(
                              a.soldPrice > 0 ? a.soldPrice : a.estimatedValue,
                              organization.currency
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Bin Relocation & Audit Edit Modal */}
      {editingAsset && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono text-slate-500">
                  {editingAsset.assetTag} · S/N {editingAsset.serialNumber}
                </p>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Relocate Bin &amp; Update Audit
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingAsset(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              {warehouses.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Warehouse
                  </label>
                  <select
                    value={editWarehouse}
                    onChange={(e) => setEditWarehouse(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  >
                    {warehouses.map((wh) => (
                      <option key={wh.id} value={wh.code}>
                        {wh.code} — {wh.name} ({wh.state})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Warehouse Bin *
                  </label>
                  <input
                    type="text"
                    required
                    value={editBin}
                    onChange={(e) => setEditBin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Audit Grade
                  </label>
                  <select
                    value={editGrade}
                    onChange={(e) => setEditGrade(e.target.value as AssetGrade)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {ASSET_GRADES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Disposition
                  </label>
                  <select
                    value={editDisposition}
                    onChange={(e) => setEditDisposition(e.target.value as AssetDisposition)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {ASSET_DISPOSITIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Est. Value ({organization.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editEstValue}
                    onChange={(e) => setEditEstValue(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => handleDelete(editingAsset.id)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-800 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Asset
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingAsset(null)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 cursor-pointer"
                  >
                    <MoveRight className="w-3.5 h-3.5" />
                    {saving ? 'Updating...' : 'Save Update'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
