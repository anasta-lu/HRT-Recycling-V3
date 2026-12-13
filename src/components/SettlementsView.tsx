import React, { useMemo, useState } from 'react';
import {
  Calculator,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  X,
  CheckCircle2,
  AlertTriangle,
  Package,
} from 'lucide-react';
import {
  Asset,
  Client,
  formatMoney,
  formatTimestamp,
  getOrderDirection,
  Order,
  Organization,
  Settlement,
  SettlementStatus,
} from '../types/erp';
import { createSettlement, updateOrder, updateSettlement } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';
import {
  buildSixStepSettlement,
  getClientContractProfile,
} from '../lib/workflowConfig';

interface Props {
  uid: string;
  organization: Organization;
  clients?: Client[];
  orders: Order[];
  assets: Asset[];
  settlements: Settlement[];
  onRefresh: () => Promise<void>;
}

const SETTLEMENT_STATUSES: SettlementStatus[] = ['Draft', 'Pending Review', 'Approved', 'Paid'];

export function SettlementsView({
  uid,
  organization,
  clients = [],
  orders,
  assets,
  settlements,
  onRefresh,
}: Props) {
  const operationalOrders = useMemo(
    () => orders.filter((o) => getOrderDirection(o.orderNumber) !== 'Sales Order'),
    [orders]
  );
  const [showModal, setShowModal] = useState(false);
  const [viewingSettlement, setViewingSettlement] = useState<Settlement | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState(operationalOrders[0]?.id || '');
  const [erasureDeduction, setErasureDeduction] = useState(0);
  const [notes, setNotes] = useState('');
  const [ackVarianceOverride, setAckVarianceOverride] = useState(false);
  const [saving, setSaving] = useState(false);

  const calcPreview = useMemo(() => {
    const ord = operationalOrders.find((o) => o.id === selectedOrderId);
    if (!ord) return null;
    const lotAssets = assets.filter((a) => a.orderId === ord.id);
    const cli = clients.find((c) => c.id === ord.clientId);
    const profile = cli ? getClientContractProfile(uid, cli) : null;
    const sixStep = buildSixStepSettlement(
      ord,
      lotAssets,
      profile,
      organization.scrapRatePerUnit || 0.45
    );

    const totalDeductions =
      sixStep.logisticsDeduction + sixStep.processingDeduction + erasureDeduction;
    const netPool = sixStep.grossResaleRevenue + sixStep.scrapRecoveryValue - totalDeductions;
    const netClientPayout =
      netPool >= 0
        ? Math.round(netPool * (ord.revenueSharePct / 100) * 100) / 100
        : Math.round(netPool * 100) / 100;

    return {
      ...sixStep,
      lotAssets,
      totalDeductions,
      netPool,
      netClientPayout,
    };
  }, [
    operationalOrders,
    assets,
    clients,
    uid,
    selectedOrderId,
    organization.scrapRatePerUnit,
    erasureDeduction,
  ]);

  // Global Consignment Inventory & KPI summary
  const consignmentStats = useMemo(() => {
    const openConsigned = assets.filter(
      (a) =>
        (a.disposition === 'In Stock' || a.disposition === 'Listed') &&
        a.grade !== 'Scrap / Harvest'
    );
    const openValue = openConsigned.reduce((sum, a) => sum + (a.estimatedValue || 0), 0);
    const totalPayouts = settlements.reduce((sum, s) => sum + s.netClientPayout, 0);
    const approvedCount = settlements.filter(
      (s) => s.status === 'Approved' || s.status === 'Paid'
    ).length;
    return {
      openCount: openConsigned.length,
      openValue,
      totalPayouts,
      approvedCount,
    };
  }, [assets, settlements]);

  const openGenerateModal = () => {
    const firstOrd = operationalOrders[0];
    if (!firstOrd) return;
    setSelectedOrderId(firstOrd.id);
    const cli = clients.find((c) => c.id === firstOrd.clientId);
    const profile = cli ? getClientContractProfile(uid, cli) : null;
    const wiped = assets.filter((a) => a.orderId === firstOrd.id && a.wipeStatus === 'Passed').length;
    setErasureDeduction(wiped * (profile?.erasureFeePerUnit ?? 15));
    setNotes('');
    setAckVarianceOverride(false);
    setShowModal(true);
  };

  const handleSelectOrder = (oid: string) => {
    setSelectedOrderId(oid);
    const ord = operationalOrders.find((o) => o.id === oid);
    const cli = ord ? clients.find((c) => c.id === ord.clientId) : null;
    const profile = cli ? getClientContractProfile(uid, cli) : null;
    const wiped = assets.filter((a) => a.orderId === oid && a.wipeStatus === 'Passed').length;
    setErasureDeduction(wiped * (profile?.erasureFeePerUnit ?? 15));
    setAckVarianceOverride(false);
  };

  const handleCreateSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calcPreview) return;
    if (!calcPreview.threeWayPassed && !ackVarianceOverride) return;
    setSaving(true);
    try {
      const stlNumber = `STL-2026-${1041 + settlements.length}`;
      const reconMeta = `[3WAY: Rec ${calcPreview.receivedUnits} | Aud ${calcPreview.auditedUnits} | Stl ${calcPreview.settledUnits} | ${calcPreview.threeWayPassed ? 'PASS' : 'ACK'}] [DEVAL: -${calcPreview.totalGradeDevaluation}] [CONSIGNED: ${calcPreview.consignedOpenUnits}]`;
      const combinedNotes = [reconMeta, notes.trim()].filter(Boolean).join(' · ').slice(0, 490);

      await createSettlement(uid, {
        settlementNumber: stlNumber,
        orderId: calcPreview.order.id,
        orderNumber: calcPreview.order.orderNumber,
        clientId: calcPreview.order.clientId,
        clientName: calcPreview.order.clientName,
        grossResaleRevenue: calcPreview.grossResaleRevenue,
        scrapRecoveryValue: calcPreview.scrapRecoveryValue,
        logisticsDeduction: calcPreview.logisticsDeduction,
        processingDeduction: calcPreview.processingDeduction,
        erasureDeduction,
        clientSharePct: calcPreview.order.revenueSharePct,
        netClientPayout: calcPreview.netClientPayout,
        status: 'Pending Review',
        notes: combinedNotes,
      });
      await onRefresh();
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (stl: Settlement, nextStatus: SettlementStatus) => {
    setSaving(true);
    try {
      await updateSettlement(stl.id, { status: nextStatus });
      if (nextStatus === 'Paid') {
        const parentOrder = orders.find((o) => o.id === stl.orderId);
        if (parentOrder && parentOrder.stage !== 'Settled') {
          await updateOrder(stl.orderId, { stage: 'Settled' });
        }
      }
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  // Viewing statement breakdown for Asset-Level Evidence
  const viewingBreakdown = useMemo(() => {
    if (!viewingSettlement) return null;
    const ord = orders.find((o) => o.id === viewingSettlement.orderId);
    const lotAssets = assets.filter((a) => a.orderId === viewingSettlement.orderId);
    const cli = clients.find((c) => c.id === viewingSettlement.clientId);
    const profile = cli ? getClientContractProfile(uid, cli) : null;
    if (!ord) return { lotAssets, sixStep: null };
    return {
      lotAssets,
      sixStep: buildSixStepSettlement(
        ord,
        lotAssets,
        profile,
        organization.scrapRatePerUnit || 0.45
      ),
    };
  }, [viewingSettlement, orders, assets, clients, uid, organization.scrapRatePerUnit]);

  return (
    <div className="space-y-5">
      {/* Stage 5 KPI & Consignment Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Cumulative Net Settlements</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {formatMoney(consignmentStats.totalPayouts, organization.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Across {settlements.length} statements
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Open Consigned Inventory</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#4B3862] mt-1">
            {consignmentStats.openCount} units
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Est. {formatMoney(consignmentStats.openValue, organization.currency)} awaiting resale
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Finance Approved / Settled</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {consignmentStats.approvedCount} / {settlements.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Ready for AR / AP ERP handoff</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Reconciliation Control</p>
          <p className="text-sm font-bold text-slate-900 mt-1.5">6-Step Explainable Tie-Out</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Agreement · Valuation · Deval · Fees · 3-Way · Evidence
          </p>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-xs text-slate-500">
          Stage 5 · Every settlement ties received units, audited/graded units, explicit grade devaluations, and contracted fees back to serial-level evidence.
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={settlements.length === 0}
            onClick={() =>
              exportToExcel(
                settlements.map((s) => ({
                  'Settlement #': s.settlementNumber,
                  'Order #': s.orderNumber,
                  Client: s.clientName,
                  [`Gross Resale (${organization.currency})`]: s.grossResaleRevenue,
                  'Scrap Recovery': s.scrapRecoveryValue,
                  Logistics: s.logisticsDeduction,
                  Processing: s.processingDeduction,
                  Erasure: s.erasureDeduction,
                  'Client Share %': s.clientSharePct,
                  [`Net Payout (${organization.currency})`]: s.netClientPayout,
                  Status: s.status,
                  'Reconciliation Audit': s.notes,
                })),
                'Client Settlements',
                `${organization.workspaceCode}_Settlements`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={operationalOrders.length === 0}
            onClick={openGenerateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Run 6-Step Settlement
          </button>
        </div>
      </div>

      {/* Settlements Ledger */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {settlements.length === 0 ? (
          <div className="p-12 text-center">
            <Calculator className="w-7 h-7 text-slate-400 mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-slate-800">No client settlements generated yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Select a processed operational IN- or OUT- order to run the 6-step reconciliation, grade devaluation schedule, and 3-way unit tie-out.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Settlement #</th>
                  <th className="py-2.5 px-4">Order / Client</th>
                  <th className="py-2.5 px-4 text-right">Gross Recovery</th>
                  <th className="py-2.5 px-4 text-right">Total Deductions</th>
                  <th className="py-2.5 px-4 text-right">Share %</th>
                  <th className="py-2.5 px-4 text-right">Net Payout</th>
                  <th className="py-2.5 px-4">Approval Status</th>
                  <th className="py-2.5 px-5 text-right">Evidence Statement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {settlements.map((stl) => {
                  const gross = stl.grossResaleRevenue + stl.scrapRecoveryValue;
                  const ded =
                    stl.logisticsDeduction + stl.processingDeduction + stl.erasureDeduction;
                  return (
                    <tr key={stl.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {stl.settlementNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{stl.clientName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {stl.orderNumber}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatMoney(gross, organization.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        −{formatMoney(ded, organization.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {stl.clientSharePct}%
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          stl.netClientPayout >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatMoney(stl.netClientPayout, organization.currency)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={stl.status}
                          disabled={saving || stl.status === 'Paid'}
                          onChange={(e) =>
                            handleAdvanceStatus(stl, e.target.value as SettlementStatus)
                          }
                          className="text-xs font-semibold bg-white border border-slate-200 rounded px-2 py-1 disabled:opacity-60"
                        >
                          {SETTLEMENT_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setViewingSettlement(stl)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 hover:text-[#4B3862] cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Explainable Statement
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 6-Step Generate Settlement Modal */}
      {showModal && calcPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-[#FAF6FF]">
              <div>
                <h3 className="font-display text-sm font-bold text-[#2A1F38]">
                  6-Step Explainable Settlement &amp; 3-Way Reconciliation
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Verify agreement terms, baseline valuation, grade devaluations, fees, and 3-way unit tie-out before publishing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleCreateSettlement}
              className="p-6 space-y-4 max-h-[80vh] overflow-y-auto text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  1. Select Operational Order Lot (IN- / OUT-) &amp; Agreement Basis *
                </label>
                <select
                  value={selectedOrderId}
                  onChange={(e) => handleSelectOrder(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
                >
                  {operationalOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.clientName} ({o.revenueSharePct}% share · {o.stage})
                    </option>
                  ))}
                </select>
                {calcPreview.contractProfile && (
                  <p className="text-[11px] text-[#4B3862] mt-1">
                    Contract: <strong>{calcPreview.contractProfile.commercialModel}</strong> · Rate
                    Card: {calcPreview.contractProfile.rateCardName}
                  </p>
                )}
              </div>

              {/* Step 5: 3-Way Reconciliation Gate */}
              <div
                className={`p-3.5 rounded-md border ${
                  calcPreview.threeWayPassed
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                    {calcPreview.threeWayPassed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-700" />
                    )}
                    Step 5 · 3-Way Reconciliation Check (Received = Audited = Settled)
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      calcPreview.threeWayPassed ? 'text-emerald-700' : 'text-amber-800'
                    }`}
                  >
                    {calcPreview.threeWayPassed ? 'PASSED' : 'VARIANCE DETECTED'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center bg-white/80 rounded p-2 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-500">Expected</div>
                    <div className="font-bold text-slate-900">{calcPreview.expectedUnits}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Received</div>
                    <div className="font-bold text-slate-900">{calcPreview.receivedUnits}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Audited</div>
                    <div className="font-bold text-slate-900">{calcPreview.auditedUnits}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Settled</div>
                    <div className="font-bold text-slate-900">{calcPreview.settledUnits}</div>
                  </div>
                </div>
                {!calcPreview.threeWayPassed && (
                  <div className="mt-2.5 space-y-2 text-[11px] text-amber-900">
                    <div>
                      Flags: Shortage {calcPreview.shortageUnits} · Unmanifested{' '}
                      {calcPreview.unmanifestedUnits} · Failed Wipes {calcPreview.failedWipeUnits} ·
                      Quarantine {calcPreview.quarantinedUnits}
                    </div>
                    <label className="flex items-center gap-2 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackVarianceOverride}
                        onChange={(e) => setAckVarianceOverride(e.target.checked)}
                      />
                      Finance supervisor acknowledges variance &amp; approves settlement with exception log
                    </label>
                  </div>
                )}
              </div>

              {/* Steps 2, 3, 4: Valuation, Explicit Grade Devaluation & Contracted Fees */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Step 2 · Baseline Grade-A / SKU Valuation ({calcPreview.lotAssets.length} lots/units)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatMoney(calcPreview.baselineValuation, organization.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-amber-800">
                  <span>Step 3 · Explicit Grading Devaluation Adjustments (B/C/Scrap)</span>
                  <span className="font-mono tabular-nums font-semibold">
                    −{formatMoney(calcPreview.totalGradeDevaluation, organization.currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="text-slate-700 font-medium">
                    Net Resale Valuation + Downstream Scrap Credit
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatMoney(
                      calcPreview.grossResaleRevenue + calcPreview.scrapRecoveryValue,
                      organization.currency
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Step 4 · Logistics &amp; Freight Deduction</span>
                  <span className="font-mono tabular-nums">
                    −{formatMoney(calcPreview.logisticsDeduction, organization.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Step 4 · Audit &amp; Processing Fee Deduction</span>
                  <span className="font-mono tabular-nums">
                    −{formatMoney(calcPreview.processingDeduction, organization.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Step 4 · Data Sanitization / COD Fee ({organization.currency})</span>
                  <input
                    type="number"
                    min={0}
                    value={erasureDeduction}
                    onChange={(e) => setErasureDeduction(Number(e.target.value))}
                    className="w-24 px-2 py-1 text-right font-mono tabular-nums bg-white border border-slate-300 rounded"
                  />
                </div>
                <div className="flex justify-between border-t border-slate-300 pt-2.5 text-sm font-bold text-slate-900">
                  <span>
                    Net Client Settlement ({calcPreview.order.revenueSharePct}% Client Share)
                  </span>
                  <span
                    className={`font-mono tabular-nums ${
                      calcPreview.netClientPayout >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(calcPreview.netClientPayout, organization.currency)}
                  </span>
                </div>
              </div>

              {/* Step 6: Consignment Notice */}
              {calcPreview.consignedOpenUnits > 0 && (
                <div className="flex items-center gap-2 px-3.5 py-2.5 bg-[#FAF6FF] border border-[#E4DEE8] rounded-md text-[11px] text-[#2A1F38]">
                  <Package className="w-4 h-4 text-[#4B3862] shrink-0" />
                  <span>
                    <strong>Consignment Tracker:</strong> {calcPreview.consignedOpenUnits} units (est.{' '}
                    {formatMoney(calcPreview.consignedOpenValue, organization.currency)}) remain in
                    unsold consigned inventory and are itemized separately in the statement evidence.
                  </span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Finance Reconciliation Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Approved against signed POD and AS/NZS 5377 weighbridge dockets..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3.5 py-2 text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || (!calcPreview.threeWayPassed && !ackVarianceOverride)}
                  className="px-4 py-2 font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Generating...' : 'Publish Pending Review Statement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Explainable Settlement Statement with Asset-Level Evidence */}
      {viewingSettlement && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between no-print bg-[#FAF6FF]">
              <span className="text-xs font-semibold text-[#2A1F38]">
                Explainable Client Settlement Statement &amp; Asset-Level Evidence
              </span>
              <div className="flex items-center gap-2">
                {viewingBreakdown?.sixStep && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!viewingBreakdown.sixStep) return;
                      exportToExcel(
                        viewingBreakdown.sixStep.lines.map((l) => ({
                          'Settlement #': viewingSettlement.settlementNumber,
                          'Order #': viewingSettlement.orderNumber,
                          'Asset Tag': l.assetTag,
                          'Serial / Lot #': l.serialNumber,
                          Item: l.itemLabel,
                          Grade: l.grade,
                          'Net Weight (kg)': l.netKg,
                          'Wipe Status': l.wipeStatus,
                          'Consignment State': l.consignmentState,
                          'Baseline Value': l.baselineValue,
                          'Grade Devaluation': -l.gradeDevaluation,
                          'Realized / Net Value': l.actualValue,
                        })),
                        'Settlement Evidence',
                        `${viewingSettlement.settlementNumber}_Evidence`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Export Evidence (.xlsx)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewingSettlement(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 max-h-[80vh] overflow-y-auto">
              <div className="flex items-start justify-between border-b-2 border-[#2A1F38] pb-5">
                <div>
                  <p className="text-xs font-semibold text-[#4B3862]">
                    {organization.companyName}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                    Explainable Settlement Statement
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {organization.facilityName} · {organization.certifications.join(' · ')}
                  </p>
                </div>
                <div className="text-right font-mono text-xs space-y-1">
                  <div className="font-bold text-slate-900">
                    {viewingSettlement.settlementNumber}
                  </div>
                  <div className="text-slate-500">Order: {viewingSettlement.orderNumber}</div>
                  <div className="text-slate-500">
                    Issued: {formatTimestamp(viewingSettlement.createdAt)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-md p-4">
                <div>
                  <span className="text-slate-500">Client Account</span>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {viewingSettlement.clientName}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Approval Status</span>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {viewingSettlement.status}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Revenue Share %</span>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {viewingSettlement.clientSharePct}%
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">3-Way Reconciliation</span>
                  <div className="font-semibold text-emerald-700 mt-0.5">
                    {viewingBreakdown?.sixStep
                      ? `Rec ${viewingBreakdown.sixStep.receivedUnits} · Aud ${viewingBreakdown.sixStep.auditedUnits} · Stl ${viewingBreakdown.sixStep.settledUnits}`
                      : 'Verified'}
                  </div>
                </div>
              </div>

              {/* Financial Summary Table */}
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2">Settlement Line Item</th>
                    <th className="py-2 text-right">Amount ({organization.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {viewingBreakdown?.sixStep && (
                    <>
                      <tr>
                        <td className="py-2.5 text-slate-600">
                          Baseline Valuation (Before Grade Adjustments)
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(
                            viewingBreakdown.sixStep.baselineValuation,
                            organization.currency
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 text-amber-800">
                          Less: Explicit Grading Devaluations (B/C/Scrap)
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-amber-800">
                          −
                          {formatMoney(
                            viewingBreakdown.sixStep.totalGradeDevaluation,
                            organization.currency
                          )}
                        </td>
                      </tr>
                    </>
                  )}
                  <tr>
                    <td className="py-2.5 text-slate-800 font-medium">
                      Realized &amp; Audited Hardware Resale Revenue
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatMoney(viewingSettlement.grossResaleRevenue, organization.currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-800">
                      Downstream Scrap &amp; Commodity Recovery Credit
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatMoney(viewingSettlement.scrapRecoveryValue, organization.currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-600">Less: Inbound Logistics &amp; Freight</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                      −{formatMoney(viewingSettlement.logisticsDeduction, organization.currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-600">Less: Audit &amp; Processing Fees</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                      −{formatMoney(viewingSettlement.processingDeduction, organization.currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-600">
                      Less: Certified Data Erasure / COD Fees
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                      −{formatMoney(viewingSettlement.erasureDeduction, organization.currency)}
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-900 font-bold text-sm">
                    <td className="py-3 text-slate-900">
                      Net Client Payout ({viewingSettlement.clientSharePct}% Share)
                    </td>
                    <td
                      className={`py-3 text-right font-mono tabular-nums ${
                        viewingSettlement.netClientPayout >= 0
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {formatMoney(viewingSettlement.netClientPayout, organization.currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Step 6: Asset-Level Evidence Drilldown */}
              {viewingBreakdown?.sixStep && viewingBreakdown.sixStep.lines.length > 0 && (
                <div>
                  <h4 className="font-display text-xs font-bold text-slate-900 mb-2">
                    Step 6 · Asset-Level Evidence &amp; Consignment Ledger (
                    {viewingBreakdown.sixStep.lines.length} Units)
                  </h4>
                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-500">
                          <th className="py-2 px-3">Serial / Tag</th>
                          <th className="py-2 px-3">Item &amp; Grade</th>
                          <th className="py-2 px-3 text-right">Net kg</th>
                          <th className="py-2 px-3">Wipe / State</th>
                          <th className="py-2 px-3 text-right">Deval</th>
                          <th className="py-2 px-3 text-right">Net Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {viewingBreakdown.sixStep.lines.map((line) => (
                          <tr key={line.assetId}>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {line.serialNumber}
                              <div className="text-[10px] font-normal text-slate-500">
                                {line.assetTag}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-slate-800">
                              <div className="truncate max-w-[220px]">{line.itemLabel}</div>
                              <div className="text-[10px] text-slate-500">{line.grade}</div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                              {line.netKg.toFixed(1)}
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-medium text-slate-800">
                                {line.consignmentState}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                Wipe: {line.wipeStatus}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700">
                              {line.gradeDevaluation > 0
                                ? `−${formatMoney(line.gradeDevaluation, organization.currency)}`
                                : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatMoney(line.actualValue, organization.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {viewingSettlement.notes && (
                <div className="text-[11px] text-slate-600 border-t border-slate-200 pt-3">
                  <strong>Reconciliation Audit Trail:</strong> {viewingSettlement.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
