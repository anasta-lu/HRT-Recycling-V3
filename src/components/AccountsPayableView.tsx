import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Plus,
  CheckCircle2,
  X,
  ExternalLink,
  ArrowUpRight,
} from 'lucide-react';
import {
  ApBill,
  BillCategory,
  buildOracleAccountString,
  deriveOracleCostCenterFromWarehouse,
  EXTERNAL_ERP_SYSTEMS,
  ExternalErpSystem,
  formatMoney,
  Organization,
  PaymentTerms,
  Vendor,
  VendorCategory,
  Warehouse,
} from '../types/erp';
import { createApBill, createJournalEntry, createVendor, updateApBill } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';

interface Props {
  uid: string;
  organization: Organization;
  warehouses: Warehouse[];
  vendors: Vendor[];
  bills: ApBill[];
  onRefresh: () => Promise<void>;
}

const VENDOR_CATEGORIES: VendorCategory[] = [
  'Downstream Recycler',
  'Freight & Logistics',
  'Data Erasure Licensing',
  'Packaging & Consumables',
  'Facility & Utilities',
];

const BILL_CATEGORIES: BillCategory[] = [
  'Downstream Processing',
  'Linehaul Freight',
  'Erasure Licenses',
  'Warehouse Ops',
  'Equipment',
];

function mapBillCategoryToOracle(category: BillCategory, warehouseCode: string): {
  debitAccount: string;
  costCenter: string;
  stream: string;
} {
  const siteCostCenter = deriveOracleCostCenterFromWarehouse(warehouseCode);
  if (category === 'Linehaul Freight') {
    return {
      debitAccount: '51200 · Inbound, Outbound & Internal Freight COGS',
      costCenter: '3100 · Logistics & Fleet Operations',
      stream: '501 · Inbound Freight & Cage Hire',
    };
  }
  if (category === 'Erasure Licenses') {
    return {
      debitAccount: '61200 · IT Subscriptions, ERP Software & Telecoms',
      costCenter: '4100 · Compliance & Erasure Lab',
      stream: '401 · ITAD & Hardware Remarketing',
    };
  }
  if (category === 'Equipment') {
    return {
      debitAccount: '51300 · Plant Equipment, Forklift & Truck Hire',
      costCenter: siteCostCenter.startsWith('1000')
        ? '2100 · Wetherill Park Recycling Plant (NSW)'
        : siteCostCenter,
      stream: '201 · E-Waste & Corporate Gate Fees',
    };
  }
  if (category === 'Warehouse Ops') {
    return {
      debitAccount: '51400 · Plant Consumables, Packaging & Maintenance',
      costCenter: siteCostCenter.startsWith('1000')
        ? '2100 · Wetherill Park Recycling Plant (NSW)'
        : siteCostCenter,
      stream: '201 · E-Waste & Corporate Gate Fees',
    };
  }
  return {
    debitAccount: '51500 · Downstream Waste & Environmental Disposal',
    costCenter: siteCostCenter.startsWith('1000')
      ? '2100 · Wetherill Park Recycling Plant (NSW)'
      : siteCostCenter,
    stream: '101 · NTCRS & Co-Regulatory IPR',
  };
}

function getApHandoffStatusLabel(status: ApBill['status']): string {
  if (status === 'Paid') return 'Finalized in External ERP';
  if (status === 'Approved') return 'Ready / Queued for ERP Sync';
  if (status === 'Overdue') return 'External ERP Follow-Up';
  return 'Draft Accrual (Local)';
}

export function AccountsPayableView({
  uid,
  organization,
  warehouses,
  vendors,
  bills,
  onRefresh,
}: Props) {
  const [targetErp, setTargetErp] = useState<ExternalErpSystem>('Oracle Fusion');
  const [tab, setTab] = useState<'bills' | 'vendors'>('bills');
  const [showBillModal, setShowBillModal] = useState(false);
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [syncingBill, setSyncingBill] = useState<ApBill | null>(null);
  const [externalErpRef, setExternalErpRef] = useState('');
  const [saving, setSaving] = useState(false);

  const defaultTaxPct = organization.taxRatePct ?? (organization.currency === 'AUD' ? 10 : 0);

  // Bill Accrual Form
  const [vendorId, setVendorId] = useState(vendors[0]?.id || '');
  const [warehouseCode, setWarehouseCode] = useState(warehouses[0]?.code || 'NSW-WP1');
  const [billCategory, setBillCategory] = useState<BillCategory>('Downstream Processing');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [subtotal, setSubtotal] = useState(850);
  const [taxPct, setTaxPct] = useState(defaultTaxPct);
  const [notes, setNotes] = useState('');

  // Vendor Form
  const [vendorCode, setVendorCode] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [vendorCategory, setVendorCategory] = useState<VendorCategory>('Downstream Recycler');
  const [abnTaxId, setAbnTaxId] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [cityState, setCityState] = useState('');
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>('Net 30');

  const summary = useMemo(() => {
    const queuedAp = bills
      .filter((b) => b.status !== 'Paid')
      .reduce((sum, b) => sum + b.totalAmount, 0);
    const finalizedAp = bills
      .filter((b) => b.status === 'Paid')
      .reduce((sum, b) => sum + b.totalAmount, 0);
    const gstInputCredits = bills.reduce((sum, b) => sum + b.taxAmount, 0);
    return { queuedAp, finalizedAp, gstInputCredits };
  }, [bills]);

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createVendor(uid, {
        vendorCode: vendorCode || `VND-${101 + vendors.length}`,
        companyName,
        category: vendorCategory,
        abnTaxId,
        contactName,
        contactEmail,
        cityState,
        paymentTerms,
        status: 'Active',
      });
      await onRefresh();
      setShowVendorModal(false);
      setVendorCode('');
      setCompanyName('');
      setAbnTaxId('');
      setContactName('');
      setContactEmail('');
      setCityState('');
    } finally {
      setSaving(false);
    }
  };

  const handleOriginateAccrual = async (e: React.FormEvent) => {
    e.preventDefault();
    const vendor = vendors.find((v) => v.id === vendorId);
    if (!vendor) return;
    setSaving(true);
    try {
      const billNum = `ACCR-2026-${5001 + bills.length}`;
      const taxAmount = Math.round(subtotal * (taxPct / 100) * 100) / 100;
      const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;
      const mapping = mapBillCategoryToOracle(billCategory, warehouseCode);
      const oracleCode = buildOracleAccountString({
        entity: '101',
        costCenterLabel: mapping.costCenter,
        naturalAccountLabel: mapping.debitAccount,
        streamLabel: mapping.stream,
      });

      await createApBill(uid, {
        billNumber: billNum,
        vendorId: vendor.id,
        vendorName: vendor.companyName,
        warehouseCode,
        category: billCategory,
        issueDate,
        dueDate,
        subtotal,
        taxPct,
        taxAmount,
        totalAmount,
        amountPaid: 0,
        status: 'Approved',
        notes: `${notes ? `${notes} · ` : ''}[Origin: Radical TG | Target: ${targetErp} | GL: ${oracleCode}]`,
      });

      // Originate operational cost accrual preview to Oracle 5-digit GL (Vendor EFT payment runs occur in external ERP)
      await createJournalEntry(uid, {
        entryNumber: `JE-AP-${Date.now().toString().slice(-4)}`,
        entryDate: issueDate,
        reference: billNum,
        description: `Operational AP Accrual ${billNum} (${targetErp} Handoff) — ${vendor.companyName}`,
        debitAccount: mapping.debitAccount,
        creditAccount: '21100 · Accounts Payable Control',
        amount: subtotal > 0 ? subtotal : 0.01,
        sourceModule: 'AP',
        dimWarehouse: warehouseCode || 'NSW-WP1',
        dimDepartment: mapping.costCenter,
        dimStream: mapping.stream,
        dimClientCode: 'UNASSIGNED',
      });

      await onRefresh();
      setShowBillModal(false);
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmExternalFinalization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syncingBill) return;
    setSaving(true);
    try {
      const refTag = externalErpRef.trim() || `${targetErp.toUpperCase().replace(/\s+/g, '')}-AP`;
      const existingNotes = syncingBill.notes || '';
      const updatedNotes = `${existingNotes}${existingNotes ? ' · ' : ''}[Finalized in ${targetErp}: ${refTag}]`.slice(
        0,
        500
      );
      await updateApBill(syncingBill.id, {
        status: 'Paid',
        amountPaid: syncingBill.totalAmount,
        notes: updatedNotes,
      });
      await onRefresh();
      setSyncingBill(null);
      setExternalErpRef('');
    } finally {
      setSaving(false);
    }
  };

  const handleExportForExternalErp = () => {
    if (tab === 'bills') {
      exportToExcel(
        bills.map((b) => {
          const mapping = mapBillCategoryToOracle(b.category, b.warehouseCode);
          const oracleString = buildOracleAccountString({
            entity: '101',
            costCenterLabel: mapping.costCenter,
            naturalAccountLabel: mapping.debitAccount,
            streamLabel: mapping.stream,
          });
          return {
            'Target External ERP': targetErp,
            'Accrual / Bill Ref #': b.billNumber,
            Vendor: b.vendorName,
            Warehouse: b.warehouseCode,
            'Cost Category': b.category,
            'Oracle 6-Segment COA': oracleString,
            'Cost Center': mapping.costCenter,
            'Natural Account': mapping.debitAccount,
            'Issue Date': b.issueDate,
            'Due Date': b.dueDate,
            'Subtotal (Excl GST)': b.subtotal,
            'GST Input Credit': b.taxAmount,
            'Total (Incl GST)': b.totalAmount,
            'Handoff Status': getApHandoffStatusLabel(b.status),
            'External Sync Notes': b.notes,
          };
        }),
        `AP_Handoff_${targetErp.replace(/\s+/g, '_')}`,
        `${organization.workspaceCode.toLowerCase()}-ap-accruals-${targetErp.toLowerCase().replace(/\s+/g, '-')}.xlsx`
      );
    } else {
      exportToExcel(
        vendors.map((v) => ({
          Code: v.vendorCode,
          Vendor: v.companyName,
          Category: v.category,
          'ABN / Tax ID': v.abnTaxId,
          Contact: v.contactName,
          Email: v.contactEmail,
          Location: v.cityState,
          Terms: v.paymentTerms,
          Status: v.status,
        })),
        'AP_Vendors',
        `${organization.workspaceCode.toLowerCase()}-vendors.xlsx`
      );
    }
  };

  const previewMapping = mapBillCategoryToOracle(billCategory, warehouseCode);
  const previewOracleCode = buildOracleAccountString({
    entity: '101',
    costCenterLabel: previewMapping.costCenter,
    naturalAccountLabel: previewMapping.debitAccount,
    streamLabel: previewMapping.stream,
  });

  return (
    <div className="space-y-5">
      {/* External ERP Subledger Handoff Banner */}
      <div className="bg-slate-900 text-white rounded-lg px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <ExternalLink className="w-3.5 h-3.5" />
            Operational Cost Accruals Only · Finalized &amp; Paid in External ERP
          </div>
          <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
            Warehouse freight, downstream disposal, and equipment accruals originate here with automatic Oracle 6-segment cost center coding. Three-way invoice matching, vendor EFT payment runs, and AP ledger closing are finalized externally in <strong className="text-white">{targetErp}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
            Target ERP:
          </label>
          <select
            value={targetErp}
            onChange={(e) => setTargetErp(e.target.value as ExternalErpSystem)}
            className="px-3 py-1.5 text-xs font-semibold bg-slate-800 text-white border border-slate-700 rounded-md focus:outline-none focus:border-[#4B3862]"
          >
            {EXTERNAL_ERP_SYSTEMS.map((erp) => (
              <option key={erp} value={erp}>
                {erp}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* AP Handoff Summary */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Queued for {targetErp} Sync</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {formatMoney(summary.queuedAp, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {bills.filter((b) => b.status !== 'Paid').length} operational cost accruals awaiting ERP import
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Finalized in External ERP</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {formatMoney(summary.finalizedAp, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {vendors.length} approved downstream &amp; freight suppliers
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Originating GST Credits</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {formatMoney(summary.gstInputCredits, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Exported to {targetErp} BAS / tax return</p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setTab('bills')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded cursor-pointer ${
              tab === 'bills' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            AP Accrual Queue ({bills.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('vendors')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded cursor-pointer ${
              tab === 'vendors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Vendors &amp; Recyclers ({vendors.length})
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportForExternalErp}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Export for {targetErp} (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setShowVendorModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Vendor
          </button>
          <button
            type="button"
            disabled={vendors.length === 0}
            onClick={() => {
              setVendorId(vendors[0]?.id || '');
              setWarehouseCode(warehouses[0]?.code || 'NSW-WP1');
              setShowBillModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Originate Cost Accrual
          </button>
        </div>
      </div>

      {tab === 'bills' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {bills.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No operational vendor cost accruals queued yet. Log downstream processing or freight accruals to export to {targetErp}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">Accrual Ref #</th>
                    <th className="py-2.5 px-4">Vendor</th>
                    <th className="py-2.5 px-4">Warehouse / Cost Stream</th>
                    <th className="py-2.5 px-4">Due Date</th>
                    <th className="py-2.5 px-4 text-right">Total (incl. GST)</th>
                    <th className="py-2.5 px-4">External ERP Sync Status</th>
                    <th className="py-2.5 px-5 text-right">Handoff Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {bills.map((b) => {
                    const isFinalized = b.status === 'Paid';
                    return (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="py-3 px-5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {b.billNumber}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">{b.vendorName}</td>
                        <td className="py-3 px-4">
                          <span className="font-mono font-semibold text-slate-800">
                            {b.warehouseCode || 'NSW-WP1'}
                          </span>
                          <span className="text-slate-400"> · </span>
                          <span className="text-slate-600">{b.category}</span>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{b.dueDate}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatMoney(b.totalAmount, organization.currency)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              isFinalized
                                ? 'text-emerald-700'
                                : b.status === 'Overdue'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {getApHandoffStatusLabel(b.status)}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {!isFinalized ? (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                setSyncingBill(b);
                                setExternalErpRef('');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              Log {targetErp} Ref
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              Locked
                            </span>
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
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {vendors.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No downstream recyclers or freight vendors added yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">Vendor</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">ABN / Tax ID</th>
                    <th className="py-2.5 px-4">Contact</th>
                    <th className="py-2.5 px-5 text-right">Terms</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {vendors.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5">
                        <div className="font-semibold text-slate-900">{v.companyName}</div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono">{v.vendorCode}</span> · {v.cityState}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{v.category}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{v.abnTaxId || '—'}</td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{v.contactName}</div>
                        <div className="text-[11px] text-slate-500">{v.contactEmail}</div>
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-slate-700">{v.paymentTerms}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* New Vendor Modal */}
      {showVendorModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Add Approved Downstream / Freight Vendor
              </h3>
              <button
                type="button"
                onClick={() => setShowVendorModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateVendor} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    value={vendorCode}
                    onChange={(e) =>
                      setVendorCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                    }
                    placeholder="VND-SMELT"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Vendor Legal Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="EcoMetals Refining Pty Ltd"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={vendorCategory}
                    onChange={(e) => setVendorCategory(e.target.value as VendorCategory)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {VENDOR_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">ABN / Tax ID</label>
                  <input
                    type="text"
                    value={abnTaxId}
                    onChange={(e) => setAbnTaxId(e.target.value)}
                    placeholder="ABN 51 824 753 556"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City, State</label>
                  <input
                    type="text"
                    value={cityState}
                    onChange={(e) => setCityState(e.target.value)}
                    placeholder="Sydney, NSW"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Terms
                  </label>
                  <select
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value as PaymentTerms)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="Due on Receipt">Due on Receipt</option>
                    <option value="Net 14">Net 14</option>
                    <option value="Net 30">Net 30</option>
                    <option value="Net 45">Net 45</option>
                  </select>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowVendorModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Create Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Originate Cost Accrual Modal */}
      {showBillModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Originate Operational AP Cost Accrual (for {targetErp})
              </h3>
              <button
                type="button"
                onClick={() => setShowBillModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleOriginateAccrual} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor *</label>
                  <select
                    required
                    value={vendorId}
                    onChange={(e) => setVendorId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.companyName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Originating Plant / Warehouse
                  </label>
                  <select
                    value={warehouseCode}
                    onChange={(e) => setWarehouseCode(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.code}>
                        {w.code} — {w.city}
                      </option>
                    ))}
                    <option value="CORP">CORP</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cost Category</label>
                  <select
                    value={billCategory}
                    onChange={(e) => setBillCategory(e.target.value as BillCategory)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {BILL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Issue Date</label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subtotal excl. GST ({organization.currency}) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="0.01"
                    value={subtotal}
                    onChange={(e) => setSubtotal(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Tax %</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={taxPct}
                    onChange={(e) => setTaxPct(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1 text-[11px]">
                <div className="font-mono font-bold text-slate-900">
                  Oracle COA (CVR Compliant): {previewOracleCode}
                </div>
                <div className="text-slate-600">
                  {previewMapping.costCenter} · {previewMapping.debitAccount}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes / Manifest Ref</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Consignment note #, freight run, or EPA waste manifest..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBillModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md cursor-pointer"
                >
                  {saving ? 'Queuing...' : `Queue Accrual for ${targetErp}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm External ERP Finalization Modal */}
      {syncingBill && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Record External ERP AP Finalization
              </h3>
              <button
                type="button"
                onClick={() => setSyncingBill(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmExternalFinalization} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Confirm that cost accrual <strong className="font-mono text-slate-900">{syncingBill.billNumber}</strong> ({syncingBill.vendorName}) has been imported and finalized in <strong>{targetErp}</strong>. Vendor payment disbursements are managed in {targetErp}.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {targetErp} Bill / Voucher Ref # *
                </label>
                <input
                  type="text"
                  required
                  value={externalErpRef}
                  onChange={(e) => setExternalErpRef(e.target.value)}
                  placeholder={`e.g., ${targetErp === 'Xero' ? 'XERO-BILL-9021' : targetErp === 'NetSuite' ? 'NS-VB-5512' : 'ORA-AP-77210'}`}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSyncingBill(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 cursor-pointer"
                >
                  {saving ? 'Updating...' : 'Mark Finalized Externally'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
