import React, { useMemo, useState } from 'react';
import {
  Plus,
  FileText,
  Printer,
  X,
  FileSpreadsheet,
  ExternalLink,
  CheckCircle2,
  ArrowUpRight,
  Banknote,
  Scale,
} from 'lucide-react';
import {
  ArInvoice,
  buildOracleAccountString,
  Client,
  deriveOracleCostCenterFromWarehouse,
  EXTERNAL_ERP_SYSTEMS,
  ExternalErpSystem,
  formatMoney,
  InvoiceType,
  isCustomerRcti,
  Order,
  Organization,
  parseRemittanceInfo,
  Warehouse,
} from '../types/erp';
import { createArInvoice, createJournalEntry, updateArInvoice } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';

interface Props {
  uid: string;
  organization: Organization;
  warehouses: Warehouse[];
  clients: Client[];
  orders: Order[];
  invoices: ArInvoice[];
  onRefresh: () => Promise<void>;
}

const INVOICE_TYPES: InvoiceType[] = [
  'Fee-for-Service',
  'Remarketing Sale',
  'Logistics & Freight',
  'Compliance Audit',
];

function mapInvoiceTypeToOracleAccounts(invoiceType: InvoiceType): {
  creditAccount: string;
  stream: string;
} {
  if (invoiceType === 'Remarketing Sale') {
    return {
      creditAccount: '41300 · Refined Commodities & Scrap Offtake',
      stream: '301 · Base Metals (Steel/Alum/Cable)',
    };
  }
  if (invoiceType === 'Logistics & Freight') {
    return {
      creditAccount: '41500 · Inbound Freight & Cage Hire Revenue',
      stream: '501 · Inbound Freight & Cage Hire',
    };
  }
  if (invoiceType === 'Compliance Audit') {
    return {
      creditAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
      stream: '101 · NTCRS & Co-Regulatory IPR',
    };
  }
  return {
    creditAccount: '41200 · E-Waste, Corporate & Solar Gate Fees',
    stream: '201 · E-Waste & Corporate Gate Fees',
  };
}

function getHandoffStatusLabel(inv: ArInvoice): string {
  const rcti = isCustomerRcti(inv);
  if (rcti) {
    if (inv.status === 'Paid') return 'Reconciled with Remittance';
    if (inv.status === 'Partially Paid') return 'Partial Remittance / Variance';
    return 'Awaiting Customer Remittance';
  }
  if (inv.status === 'Paid') return 'Finalized in External ERP';
  if (inv.status === 'Overdue') return 'External ERP Follow-Up';
  if (inv.status === 'Sent') return 'Queued for ERP Export';
  return 'Draft (Local Origination)';
}

export function AccountsReceivableView({
  uid,
  organization,
  warehouses,
  clients,
  orders,
  invoices,
  onRefresh,
}: Props) {
  const [activeTab, setActiveTab] = useState<'outbound' | 'rcti'>('outbound');
  const [targetErp, setTargetErp] = useState<ExternalErpSystem>('Oracle Fusion');

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [showLogRcti, setShowLogRcti] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<ArInvoice | null>(null);
  const [syncingInvoice, setSyncingInvoice] = useState<ArInvoice | null>(null);
  const [reconcilingRcti, setReconcilingRcti] = useState<ArInvoice | null>(null);

  // Sync / Remittance form state
  const [externalErpRef, setExternalErpRef] = useState('');
  const [remittanceRef, setRemittanceRef] = useState('');
  const [bankDepositDate, setBankDepositDate] = useState(new Date().toISOString().slice(0, 10));
  const [remittanceAmount, setRemittanceAmount] = useState(0);
  const [rctiErpRef, setRctiErpRef] = useState('');
  const [saving, setSaving] = useState(false);

  const defaultTaxPct = organization.taxRatePct ?? (organization.currency === 'AUD' ? 10 : 0);

  // Outbound Draft / Customer RCTI shared form fields
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [orderNumber, setOrderNumber] = useState('');
  const [customerRctiNumber, setCustomerRctiNumber] = useState('');
  const [weighbridgeDocket, setWeighbridgeDocket] = useState('');
  const [invoiceType, setInvoiceType] = useState<InvoiceType>('Fee-for-Service');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10)
  );
  const [subtotal, setSubtotal] = useState(1200);
  const [taxPct, setTaxPct] = useState(defaultTaxPct);
  const [dimWarehouse, setDimWarehouse] = useState(warehouses[0]?.code || 'NSW-WP1');
  const [notes, setNotes] = useState('');

  const outboundInvoices = useMemo(
    () => invoices.filter((inv) => !isCustomerRcti(inv)),
    [invoices]
  );

  const rctiInvoices = useMemo(
    () => invoices.filter((inv) => isCustomerRcti(inv)),
    [invoices]
  );

  // Metrics split cleanly between Our Outbound AR Handoff vs Customer-Issued RCTIs
  const queueMetrics = useMemo(() => {
    let outboundQueued = 0;
    let outboundQueuedCount = 0;
    let outboundFinalized = 0;
    let rctiAwaiting = 0;
    let rctiAwaitingCount = 0;
    let rctiReconciled = 0;
    let rctiReconciledCount = 0;
    let gstTotal = 0;

    invoices.forEach((inv) => {
      gstTotal += inv.taxAmount;
      if (isCustomerRcti(inv)) {
        if (inv.status === 'Paid') {
          rctiReconciled += inv.amountPaid || inv.totalAmount;
          rctiReconciledCount += 1;
        } else {
          rctiAwaiting += inv.totalAmount;
          rctiAwaitingCount += 1;
        }
      } else {
        if (inv.status === 'Paid') {
          outboundFinalized += inv.totalAmount;
        } else {
          outboundQueued += inv.totalAmount;
          outboundQueuedCount += 1;
        }
      }
    });

    return {
      outboundQueued,
      outboundQueuedCount,
      outboundFinalized,
      rctiAwaiting,
      rctiAwaitingCount,
      rctiReconciled,
      rctiReconciledCount,
      gstTotal,
    };
  }, [invoices]);

  const handleOriginateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;
    setSaving(true);
    try {
      const invNum = `INV-17${String(810 + invoices.length).padStart(3, '0')}`;
      const taxAmount = Math.round(subtotal * (taxPct / 100) * 100) / 100;
      const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;
      const mapping = mapInvoiceTypeToOracleAccounts(invoiceType);
      const costCenter = deriveOracleCostCenterFromWarehouse(dimWarehouse);
      const oracleCode = buildOracleAccountString({
        entity: '101',
        costCenterLabel: costCenter,
        naturalAccountLabel: mapping.creditAccount,
        streamLabel: mapping.stream,
        clientOrIcCode: client.accountCode,
      });

      await createArInvoice(uid, {
        invoiceNumber: invNum,
        clientId: client.id,
        clientName: client.companyName,
        orderNumber,
        invoiceType,
        issueDate,
        dueDate,
        subtotal,
        taxPct,
        taxAmount,
        totalAmount,
        amountPaid: 0,
        status: 'Sent',
        notes: `${notes ? `${notes} · ` : ''}[Origin: Radical TG | Target: ${targetErp} | GL: ${oracleCode}]`,
      });

      await createJournalEntry(uid, {
        entryNumber: `JE-AR-${Date.now().toString().slice(-4)}`,
        entryDate: issueDate,
        reference: invNum,
        description: `Operational AR Draft ${invNum} (${targetErp} Handoff) — ${client.companyName}`,
        debitAccount: '12100 · Accounts Receivable Control',
        creditAccount: mapping.creditAccount,
        amount: subtotal > 0 ? subtotal : 0.01,
        sourceModule: 'AR',
        dimWarehouse: dimWarehouse || 'NSW-WP1',
        dimDepartment: costCenter,
        dimStream: mapping.stream,
        dimClientCode: client.accountCode,
      });

      await onRefresh();
      setShowCreate(false);
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleLogCustomerRcti = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;
    setSaving(true);
    try {
      const cleanRcti =
        customerRctiNumber.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
        `RCTI-${88430 + invoices.length}`;
      const finalRctiNum = cleanRcti.startsWith('RCTI') ? cleanRcti : `RCTI-${cleanRcti}`;
      const taxAmount = Math.round(subtotal * (taxPct / 100) * 100) / 100;
      const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;
      const costCenter = deriveOracleCostCenterFromWarehouse(dimWarehouse);
      const oracleCode = buildOracleAccountString({
        entity: '101',
        costCenterLabel: costCenter,
        naturalAccountLabel: '41300 · Refined Commodities & Scrap Offtake',
        streamLabel: '301 · Base Metals (Steel/Alum/Cable)',
        clientOrIcCode: client.accountCode,
      });

      const docketPart = weighbridgeDocket.trim() ? `Docket #${weighbridgeDocket.trim()} · ` : '';
      const composedNotes =
        `[CUSTOMER_RCTI] Customer-raised RCTI logged for remittance matching · ${docketPart}${notes ? `${notes} · ` : ''}[GL: ${oracleCode}]`.slice(
          0,
          500
        );

      await createArInvoice(uid, {
        invoiceNumber: finalRctiNum,
        clientId: client.id,
        clientName: client.companyName,
        orderNumber,
        invoiceType: 'Remarketing Sale',
        issueDate,
        dueDate,
        subtotal,
        taxPct,
        taxAmount,
        totalAmount,
        amountPaid: 0,
        status: 'Sent',
        notes: composedNotes,
      });

      await createJournalEntry(uid, {
        entryNumber: `JE-RCTI-${Date.now().toString().slice(-4)}`,
        entryDate: issueDate,
        reference: finalRctiNum,
        description: `Customer-Issued RCTI ${finalRctiNum} (Awaiting Remittance) — ${client.companyName}`,
        debitAccount: '12100 · Accounts Receivable Control',
        creditAccount: '41300 · Refined Commodities & Scrap Offtake',
        amount: subtotal > 0 ? subtotal : 0.01,
        sourceModule: 'AR',
        dimWarehouse: dimWarehouse || 'VIC-TRG',
        dimDepartment: costCenter,
        dimStream: '301 · Base Metals (Steel/Alum/Cable)',
        dimClientCode: client.accountCode,
      });

      await onRefresh();
      setShowLogRcti(false);
      setCustomerRctiNumber('');
      setWeighbridgeDocket('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmExternalFinalization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syncingInvoice) return;
    setSaving(true);
    try {
      const refTag = externalErpRef.trim() || `${targetErp.toUpperCase().replace(/\s+/g, '')}-SYNC`;
      const existingNotes = syncingInvoice.notes || '';
      const updatedNotes = `${existingNotes}${existingNotes ? ' · ' : ''}[Finalized in ${targetErp}: ${refTag}]`.slice(
        0,
        500
      );
      // Two-step update ensures full compliance with Firestore rules for both admin and standard users
      await updateArInvoice(syncingInvoice.id, {
        notes: updatedNotes,
        status: syncingInvoice.status,
      });
      await updateArInvoice(syncingInvoice.id, {
        status: 'Paid',
        amountPaid: syncingInvoice.totalAmount,
      });
      await onRefresh();
      setSyncingInvoice(null);
      setExternalErpRef('');
    } finally {
      setSaving(false);
    }
  };

  const handleReconcileCustomerRemittance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcilingRcti) return;
    setSaving(true);
    try {
      const variance = Math.round((remittanceAmount - reconcilingRcti.totalAmount) * 100) / 100;
      const cleanRemRef = remittanceRef.trim() || `REM-${Date.now().toString().slice(-6)}`;
      const cleanErpRef =
        rctiErpRef.trim() || `${targetErp.toUpperCase().replace(/\s+/g, '')}-BANK-REC`;
      const existingNotes = reconcilingRcti.notes || '';
      const reconTag = `[REMITTANCE_RECONCILED | Remittance: ${cleanRemRef} | BankDate: ${bankDepositDate} | Received: $${remittanceAmount.toFixed(2)} | Variance: $${variance.toFixed(2)} | Finalized in ${targetErp}: ${cleanErpRef}]`;
      const updatedNotes = `${existingNotes}${existingNotes ? ' · ' : ''}${reconTag}`.slice(0, 500);
      const nextStatus: ArInvoice['status'] =
        Math.abs(variance) < 0.05 || remittanceAmount >= reconcilingRcti.totalAmount
          ? 'Paid'
          : 'Partially Paid';

      // Two-step Firestore-rules-compliant update
      await updateArInvoice(reconcilingRcti.id, {
        notes: updatedNotes,
        status: reconcilingRcti.status,
      });
      await updateArInvoice(reconcilingRcti.id, {
        amountPaid: Math.max(0, remittanceAmount),
        status: nextStatus,
      });

      await createJournalEntry(uid, {
        entryNumber: `JE-REM-${Date.now().toString().slice(-4)}`,
        entryDate: bankDepositDate,
        reference: cleanRemRef,
        description: `Customer RCTI ${reconcilingRcti.invoiceNumber} Remittance Reconciled (${cleanRemRef}) — ${reconcilingRcti.clientName}`,
        debitAccount: '11100 · Cash & Operating Bank (AUD)',
        creditAccount: '12100 · Accounts Receivable Control',
        amount: remittanceAmount > 0 ? remittanceAmount : 0.01,
        sourceModule: 'AR',
        dimWarehouse: warehouses[0]?.code || 'VIC-TRG',
        dimDepartment: '1000 · Corporate & Executive HQ',
        dimStream: '000 · Balance Sheet / Unallocated',
        dimClientCode: '000-NONE',
      });

      await onRefresh();
      setReconcilingRcti(null);
      setRemittanceRef('');
      setRctiErpRef('');
    } finally {
      setSaving(false);
    }
  };

  const handleExportForExternalErp = (mode: 'outbound' | 'rcti') => {
    const defaultWh = warehouses[0]?.code || 'NSW-WP1';
    const list = mode === 'rcti' ? rctiInvoices : outboundInvoices;
    exportToExcel(
      list.map((inv) => {
        const mapping = mapInvoiceTypeToOracleAccounts(inv.invoiceType);
        const cc = deriveOracleCostCenterFromWarehouse(defaultWh);
        const oracleString = buildOracleAccountString({
          entity: '101',
          costCenterLabel: cc,
          naturalAccountLabel: mapping.creditAccount,
          streamLabel: mapping.stream,
        });
        const rem = parseRemittanceInfo(inv.notes);
        return {
          'Target External ERP': targetErp,
          'Document Mode': mode === 'rcti' ? 'Customer-Issued RCTI' : 'Outbound AR Draft',
          'Document / RCTI #': inv.invoiceNumber,
          'Customer Name': inv.clientName,
          'Order Ref': inv.orderNumber || 'Standalone',
          'Billing Category': inv.invoiceType,
          'Issue Date': inv.issueDate,
          'Due Date': inv.dueDate,
          'Oracle 6-Segment COA': oracleString,
          'Subtotal (Excl GST)': inv.subtotal,
          'GST %': inv.taxPct,
          'GST Amount': inv.taxAmount,
          'Total (Incl GST)': inv.totalAmount,
          'Remittance Received': inv.amountPaid,
          'Remittance Advice #': rem.remittanceRef || '—',
          'Bank EFT Date': rem.bankDate || '—',
          'Variance ($)': rem.variance !== null ? rem.variance : '—',
          'Sync / Recon Status': getHandoffStatusLabel(inv),
          Notes: inv.notes,
        };
      }),
      mode === 'rcti' ? 'Customer_RCTI_Remittance' : `AR_Handoff_${targetErp.replace(/\s+/g, '_')}`,
      `${organization.workspaceCode.toLowerCase()}-${mode === 'rcti' ? 'customer-rcti-remittance' : `ar-handoff-${targetErp.toLowerCase().replace(/\s+/g, '-')}`}.xlsx`
    );
  };

  const displayedList = activeTab === 'rcti' ? rctiInvoices : outboundInvoices;

  return (
    <div className="space-y-5">
      {/* External ERP Subledger & Customer RCTI Notice */}
      <div className="bg-[#2A1F38] text-white rounded-lg px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F2994A]">
            <ExternalLink className="w-3.5 h-3.5" />
            External ERP AR Handoff &amp; Customer-Issued RCTI Remittance Reconciliation
          </div>
          <p className="text-xs text-[#E7DDF0] max-w-3xl leading-relaxed">
            Our outbound tax invoices originate here with locked Oracle 6-segment COA coding and finalize in <strong className="text-white">{targetErp}</strong>. For scrap/commodity buyers using <strong className="text-white">Customer-Issued RCTIs</strong> (where the buyer raises the invoice and pays from their end), log their RCTI and reconcile it directly against their <strong className="text-white">Remittance Advice</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-[11px] font-semibold text-[#B7A3DA] whitespace-nowrap">
            Target ERP:
          </label>
          <select
            value={targetErp}
            onChange={(e) => setTargetErp(e.target.value as ExternalErpSystem)}
            className="px-3 py-1.5 text-xs font-semibold bg-[#3A2C4E] text-white border border-[#5A4678] rounded-md focus:outline-none focus:border-[#F2994A]"
          >
            {EXTERNAL_ERP_SYSTEMS.map((erp) => (
              <option key={erp} value={erp}>
                {erp}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Outbound Drafts Queued ({targetErp})</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
            {formatMoney(queueMetrics.outboundQueued, organization.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {queueMetrics.outboundQueuedCount} drafts pending external ERP sync
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Customer RCTIs Awaiting Remittance</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-amber-700 mt-1">
            {formatMoney(queueMetrics.rctiAwaiting, organization.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {queueMetrics.rctiAwaitingCount} buyer-raised RCTIs pending payment match
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Customer RCTIs Reconciled</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-emerald-700 mt-1">
            {formatMoney(queueMetrics.rctiReconciled, organization.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {queueMetrics.rctiReconciledCount} matched to customer remittance advice
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Combined 10% AU GST (BAS)</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
            {formatMoney(queueMetrics.gstTotal, organization.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Passed to {targetErp} BAS subledger
          </p>
        </div>
      </div>

      {/* Mode Switch Tabs + Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setActiveTab('outbound')}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'outbound'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Outbound AR Handoff ({outboundInvoices.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rcti')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'rcti'
                ? 'bg-white text-[#2A1F38] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 text-emerald-700" />
            Customer-Issued RCTIs &amp; Remittance ({rctiInvoices.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleExportForExternalErp(activeTab)}
            disabled={displayedList.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            {activeTab === 'rcti'
              ? 'Export RCTI & Remittance (.xlsx)'
              : `Export Batch for ${targetErp} (.xlsx)`}
          </button>

          {activeTab === 'rcti' ? (
            <button
              type="button"
              disabled={clients.length === 0}
              onClick={() => {
                setClientId(
                  clients.find((c) => c.accountCode === 'INFRABUILD')?.id || clients[0]?.id || ''
                );
                setOrderNumber(
                  orders.find((o) => o.orderNumber.startsWith('OUT'))?.orderNumber || ''
                );
                setDimWarehouse(
                  warehouses.find((w) => w.code === 'VIC-TRG')?.code || warehouses[0]?.code || 'VIC-TRG'
                );
                setCustomerRctiNumber(`RCTI-${88435 + invoices.length}`);
                setWeighbridgeDocket('');
                setSubtotal(5200);
                setNotes('');
                setShowLogRcti(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Customer RCTI
            </button>
          ) : (
            <button
              type="button"
              disabled={clients.length === 0}
              onClick={() => {
                setClientId(clients[0]?.id || '');
                setDimWarehouse(warehouses[0]?.code || 'NSW-WP1');
                setSubtotal(1200);
                setNotes('');
                setShowCreate(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Originate Draft Billing
            </button>
          )}
        </div>
      </div>

      {/* Contextual Explainer for Customer-Issued RCTI tab */}
      {activeTab === 'rcti' && (
        <div className="px-4 py-3 rounded-md bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
          <Scale className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <strong>Customer-Issued RCTI Workflow (Recipient Created Tax Invoice):</strong> Scrap metal &amp; commodity buyers (e.g., InfraBuild Recycling) issue the RCTI from their own billing system after weighbridge grading and remit payment directly to our bank account. Log the buyer&apos;s RCTI here and click <strong>Reconcile Remittance</strong> once their Remittance Advice arrives to verify exact match or flag any weight/price variance.
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {displayedList.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            {activeTab === 'rcti'
              ? 'No Customer-Issued RCTIs logged yet. Click Log Customer RCTI when a buyer issues an RCTI from their system.'
              : `No draft billing packages originated yet. Click Originate Draft Billing to queue an operational invoice for ${targetErp}.`}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">
                    {activeTab === 'rcti' ? 'Customer RCTI #' : 'Draft Ref #'}
                  </th>
                  <th className="py-2.5 px-4">
                    {activeTab === 'rcti' ? 'Buyer / Linked OUT- Order' : 'Client / Order'}
                  </th>
                  <th className="py-2.5 px-4">
                    {activeTab === 'rcti' ? 'Remittance Advice / Bank Date' : 'Billing Stream'}
                  </th>
                  <th className="py-2.5 px-4">
                    {activeTab === 'rcti' ? 'RCTI Date' : 'Due Date'}
                  </th>
                  <th className="py-2.5 px-4 text-right">
                    {activeTab === 'rcti' ? 'RCTI Total / Received' : 'Total (incl. GST)'}
                  </th>
                  <th className="py-2.5 px-4">
                    {activeTab === 'rcti' ? 'Remittance Reconciliation' : 'External ERP Sync Status'}
                  </th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {displayedList.map((inv) => {
                  const isFinalized = inv.status === 'Paid';
                  const rcti = isCustomerRcti(inv);
                  const remInfo = parseRemittanceInfo(inv.notes);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </div>
                        {rcti && (
                          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                            Buyer-Issued RCTI
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{inv.clientName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {inv.orderNumber || 'Standalone'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {rcti ? (
                          remInfo.remittanceRef ? (
                            <div>
                              <div className="font-mono font-semibold text-slate-800">
                                {remInfo.remittanceRef}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Bank EFT: {remInfo.bankDate || '—'}
                                {remInfo.variance !== null && (
                                  <span
                                    className={
                                      Math.abs(remInfo.variance) < 0.05
                                        ? ' text-emerald-700 font-semibold'
                                        : ' text-amber-700 font-semibold'
                                    }
                                  >
                                    {' '}
                                    · Var: {formatMoney(remInfo.variance, organization.currency)}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-amber-700 font-medium">
                              Pending buyer remittance advice
                            </span>
                          )
                        ) : (
                          inv.invoiceType
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {rcti ? inv.issueDate : inv.dueDate}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatMoney(inv.totalAmount, organization.currency)}
                        </div>
                        {rcti && inv.amountPaid > 0 && (
                          <div className="text-[11px] text-emerald-700">
                            Remitted: {formatMoney(inv.amountPaid, organization.currency)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            isFinalized
                              ? 'text-emerald-700'
                              : inv.status === 'Overdue'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {getHandoffStatusLabel(inv)}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {!isFinalized ? (
                            rcti ? (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => {
                                  setReconcilingRcti(inv);
                                  setRemittanceRef(`REM-${inv.clientName.slice(0, 2).toUpperCase()}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`);
                                  setBankDepositDate(new Date().toISOString().slice(0, 10));
                                  setRemittanceAmount(inv.totalAmount);
                                  setRctiErpRef('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 cursor-pointer"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                Reconcile Remittance
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => {
                                  setSyncingInvoice(inv);
                                  setExternalErpRef('');
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                                Log {targetErp} Ref
                              </button>
                            )
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              {rcti ? 'Matched' : 'Locked'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingInvoice(inv)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 hover:text-[#4B3862] cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Preview
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: Originate Outbound Draft Billing */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Originate Draft AR Billing Package (for {targetErp})
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleOriginateDraft} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Client *</label>
                  <select
                    required
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Linked Order (SO- / IN- / OUT-)
                  </label>
                  <select
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">Standalone Operational Draft</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.orderNumber}>
                        {o.orderNumber} ({o.clientName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing Stream (Oracle Mapped)
                  </label>
                  <select
                    value={invoiceType}
                    onChange={(e) => setInvoiceType(e.target.value as InvoiceType)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {INVOICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Originating Warehouse (SLA Cost Center)
                  </label>
                  <select
                    value={dimWarehouse}
                    onChange={(e) => setDimWarehouse(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.code}>
                        {w.code} — {w.city}
                      </option>
                    ))}
                    <option value="CORP">CORP (Head Office)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Issue Date</label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GST / Tax Rate (%)
                  </label>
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

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Total incl. {taxPct}% GST</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {formatMoney(subtotal * (1 + taxPct / 100), organization.currency)}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Oracle COA:{' '}
                  {buildOracleAccountString({
                    entity: '101',
                    costCenterLabel: deriveOracleCostCenterFromWarehouse(dimWarehouse),
                    naturalAccountLabel: mapInvoiceTypeToOracleAccounts(invoiceType).creditAccount,
                    streamLabel: mapInvoiceTypeToOracleAccounts(invoiceType).stream,
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Operational Line Reference / BOL #
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="BOL #, weighbridge docket #, or NTCRS batch summary for finance team..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
                >
                  {saving ? 'Queuing...' : `Queue Draft for ${targetErp}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Log Customer-Issued RCTI */}
      {showLogRcti && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Log Customer-Issued RCTI (Buyer Self-Billing)
              </h3>
              <button
                type="button"
                onClick={() => setShowLogRcti(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleLogCustomerRcti} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Record a Recipient Created Tax Invoice raised by the customer/metal buyer on their end. Once their EFT remittance arrives, click <strong>Reconcile Remittance</strong> to match and close.
              </p>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer / RCTI Issuer *
                  </label>
                  <select
                    required
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Linked Outbound / SO Order
                  </label>
                  <select
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                  >
                    <option value="">Standalone RCTI</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.orderNumber}>
                        {o.orderNumber} ({o.clientName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer RCTI Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerRctiNumber}
                    onChange={(e) =>
                      setCustomerRctiNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                    }
                    placeholder="RCTI-88435"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Weighbridge Docket #
                  </label>
                  <input
                    type="text"
                    value={weighbridgeDocket}
                    onChange={(e) => setWeighbridgeDocket(e.target.value)}
                    placeholder="WB-884210"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dispatching Plant (Cost Center)
                  </label>
                  <select
                    value={dimWarehouse}
                    onChange={(e) => setDimWarehouse(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.code}>
                        {w.code} — {w.city}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer RCTI Issue Date
                  </label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    RCTI Subtotal excl. GST ({organization.currency}) *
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    AU GST (%)
                  </label>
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

              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-md flex items-center justify-between text-xs">
                <span className="text-emerald-900 font-medium">
                  Expected Customer EFT Remittance (incl. {taxPct}% GST)
                </span>
                <span className="font-mono tabular-nums font-bold text-emerald-900">
                  {formatMoney(subtotal * (1 + taxPct / 100), organization.currency)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Commodity / Grade Summary
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Aluminium Irony 2.45T + Clean Steel scrap offtake graded at buyer weighbridge"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLogRcti(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
                >
                  {saving ? 'Logging...' : 'Log Customer RCTI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Reconcile Customer RCTI with Remittance Advice */}
      {reconcilingRcti && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Reconcile Customer RCTI Remittance
              </h3>
              <button
                type="button"
                onClick={() => setReconcilingRcti(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleReconcileCustomerRemittance} className="p-6 space-y-4">
              <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer RCTI #:</span>
                  <span className="font-mono font-bold text-slate-900">{reconcilingRcti.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Buyer / Issuer:</span>
                  <span className="font-semibold text-slate-900">{reconcilingRcti.clientName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer RCTI Total (incl. GST):</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatMoney(reconcilingRcti.totalAmount, organization.currency)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remittance Advice # *
                  </label>
                  <input
                    type="text"
                    required
                    value={remittanceRef}
                    onChange={(e) => setRemittanceRef(e.target.value)}
                    placeholder="REM-IB-20260728"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bank EFT Deposit Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={bankDepositDate}
                    onChange={(e) => setBankDepositDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Remittance Amount Received ({organization.currency}) *
                </label>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="0.01"
                  value={remittanceAmount}
                  onChange={(e) => setRemittanceAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                />
                {(() => {
                  const diff = Math.round((remittanceAmount - reconcilingRcti.totalAmount) * 100) / 100;
                  const exact = Math.abs(diff) < 0.05;
                  return (
                    <p
                      className={`mt-1 text-[11px] font-mono font-semibold ${
                        exact ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {exact
                        ? 'Variance: $0.00 (Exact Remittance Match)'
                        : `Variance vs RCTI: ${diff > 0 ? '+' : ''}${formatMoney(diff, organization.currency)} (${diff < 0 ? 'Short-pay / Deduction' : 'Overpayment'})`}
                    </p>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {targetErp} Bank Recon Ref #
                </label>
                <input
                  type="text"
                  value={rctiErpRef}
                  onChange={(e) => setRctiErpRef(e.target.value)}
                  placeholder={`e.g., ${targetErp === 'Xero' ? 'XERO-REC-8842' : 'ORA-CM-90412'}`}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReconcilingRcti(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 cursor-pointer"
                >
                  {saving ? 'Reconciling...' : 'Confirm Remittance Match'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Confirm External ERP Sync Ref (Outbound AR) */}
      {syncingInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Record External ERP Finalization
              </h3>
              <button
                type="button"
                onClick={() => setSyncingInvoice(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmExternalFinalization} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Confirm that draft <strong className="font-mono text-slate-900">{syncingInvoice.invoiceNumber}</strong> ({syncingInvoice.clientName}) has been imported and finalized in <strong>{targetErp}</strong>. Payments and customer AR aging are managed in {targetErp}.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {targetErp} Invoice / Document Ref # *
                </label>
                <input
                  type="text"
                  required
                  value={externalErpRef}
                  onChange={(e) => setExternalErpRef(e.target.value)}
                  placeholder={`e.g., ${targetErp === 'Xero' ? 'XERO-INV-17801' : targetErp === 'NetSuite' ? 'NS-INV-44210' : 'ORA-AR-88412'}`}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSyncingInvoice(null)}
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

      {/* Modal 5: Printable Document / RCTI Remittance Preview */}
      {viewingInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
            <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 no-print">
              <span className="text-xs font-semibold text-slate-700">
                {isCustomerRcti(viewingInvoice)
                  ? `Customer-Issued RCTI & Remittance Advice · ${viewingInvoice.invoiceNumber}`
                  : `Operational Billing Draft · ${viewingInvoice.invoiceNumber}`}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setViewingInvoice(null)}
                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-8 space-y-6">
              <div className="flex justify-between items-start border-b-2 border-slate-900 pb-5">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#4B3862]">
                    {isCustomerRcti(viewingInvoice)
                      ? 'BUYER-ISSUED RECIPIENT CREATED TAX INVOICE · REMITTANCE RECONCILIATION'
                      : `OPERATIONAL PRO-FORMA · FINALIZED IN ${targetErp.toUpperCase()}`}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                    {isCustomerRcti(viewingInvoice)
                      ? 'CUSTOMER RCTI RECONCILIATION'
                      : 'BILLING HANDOFF DRAFT'}
                  </h2>
                  <p className="text-xs font-semibold text-slate-800 mt-1">
                    {organization.companyName}
                  </p>
                  {organization.taxId && (
                    <p className="text-xs font-mono text-slate-600">{organization.taxId}</p>
                  )}
                  <p className="text-xs text-slate-500">{organization.facilityAddress}</p>
                </div>
                <div className="text-right font-mono text-xs space-y-0.5">
                  <div className="font-bold text-slate-900">{viewingInvoice.invoiceNumber}</div>
                  <div className="text-slate-600">Date: {viewingInvoice.issueDate}</div>
                  <div className="text-slate-600">Due: {viewingInvoice.dueDate}</div>
                  <div className="font-semibold text-slate-900">
                    {getHandoffStatusLabel(viewingInvoice)}
                  </div>
                </div>
              </div>

              <div className="text-xs">
                <p className="text-slate-500">
                  {isCustomerRcti(viewingInvoice) ? 'RCTI Issuing Buyer / Payer' : 'Customer / Counterparty'}
                </p>
                <p className="font-bold text-sm text-slate-900 mt-0.5">{viewingInvoice.clientName}</p>
                {viewingInvoice.orderNumber && (
                  <p className="font-mono text-slate-600">Order Ref: {viewingInvoice.orderNumber}</p>
                )}
              </div>

              <table className="w-full text-xs border-collapse border-y border-slate-200">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-3 text-slate-800">
                      <div className="font-semibold">{viewingInvoice.invoiceType}</div>
                      {viewingInvoice.notes && (
                        <div className="text-slate-500 mt-0.5">{viewingInvoice.notes}</div>
                      )}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(viewingInvoice.subtotal, organization.currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-600">GST / Tax ({viewingInvoice.taxPct}%)</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {formatMoney(viewingInvoice.taxAmount, organization.currency)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 font-bold text-sm">
                    <td className="py-3 px-2 text-slate-900">
                      {isCustomerRcti(viewingInvoice)
                        ? `Customer RCTI Total (${organization.currency})`
                        : `Total Amount (${organization.currency})`}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-900">
                      {formatMoney(viewingInvoice.totalAmount, organization.currency)}
                    </td>
                  </tr>
                  {isCustomerRcti(viewingInvoice) && (
                    <tr className="bg-emerald-50/70 font-semibold text-xs">
                      <td className="py-2.5 px-2 text-emerald-900">
                        Customer Remittance Received ({parseRemittanceInfo(viewingInvoice.notes).remittanceRef || 'Pending'})
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-900">
                        {formatMoney(viewingInvoice.amountPaid, organization.currency)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
