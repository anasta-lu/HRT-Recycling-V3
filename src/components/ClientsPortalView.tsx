import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  FileSpreadsheet,
  Plus,
  ArrowLeft,
  ShieldCheck,
  Printer,
  X,
  SlidersHorizontal,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  ASSET_GRADES,
  Asset,
  Client,
  ComplianceStandard,
  ContractType,
  CONTROLLED_MASTER_ITEMS,
  CONTROLLED_MATERIAL_GROUPS,
  formatMoney,
  formatWeight,
  getOrderDirection,
  Order,
  Organization,
  Settlement,
} from '../types/erp';
import { createClient } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';
import {
  ClientContractProfile,
  CommercialModel,
  computeOrderSlaStatus,
  getClientContractProfile,
  parseAssetTareAndException,
  saveClientContractProfile,
} from '../lib/workflowConfig';

interface Props {
  uid: string;
  organization: Organization;
  clients: Client[];
  orders: Order[];
  assets: Asset[];
  settlements: Settlement[];
  onRefresh: () => Promise<void>;
}

const CONTRACT_TYPES: ContractType[] = [
  'Revenue Share',
  'Fee-for-Service',
  'Hybrid ITAD',
  'Enterprise SLA',
];

const COMMERCIAL_MODELS: CommercialModel[] = [
  'Revenue Share',
  'Fee-for-Service',
  'Outright Purchase',
  'Hybrid',
];

const COMPLIANCE_STANDARDS: ComplianceStandard[] = [
  'NIST 800-88 Purge',
  'NIST 800-88 Clear',
  'DoD 5220.22-M',
  'Physical Shredding',
];

export function ClientsPortalView({
  uid,
  organization,
  clients,
  orders,
  assets,
  settlements,
  onRefresh,
}: Props) {
  const [showModal, setShowModal] = useState(false);
  const [portalClientId, setPortalClientId] = useState<string | null>(null);
  const [editingContractClient, setEditingContractClient] = useState<Client | null>(null);
  const [contractDraft, setContractDraft] = useState<ClientContractProfile | null>(null);
  const [contractVersion, setContractVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // New client form
  const [companyName, setCompanyName] = useState('');
  const [accountCode, setAccountCode] = useState('');
  const [industry, setIndustry] = useState('Technology');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [contractType, setContractType] = useState<ContractType>('Revenue Share');
  const [defaultRevSharePct, setDefaultRevSharePct] = useState(organization.defaultRevSharePct);
  const [complianceStandard, setComplianceStandard] =
    useState<ComplianceStandard>('NIST 800-88 Purge');

  const contractMap = useMemo(() => {
    const map: Record<string, ClientContractProfile> = {};
    clients.forEach((c) => {
      map[c.id] = getClientContractProfile(uid, c);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients, uid, contractVersion]);

  const openContractEditor = (client: Client) => {
    setEditingContractClient(client);
    setContractDraft(getClientContractProfile(uid, client));
    setSavedNotice(null);
  };

  const handleSaveContractProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractDraft || !editingContractClient) return;
    saveClientContractProfile(uid, contractDraft);
    setContractVersion((v) => v + 1);
    setSavedNotice(
      `Saved ${editingContractClient.companyName} Rate Card & SLA schedule. New Sales Orders and Dock Receipts now inherit these terms automatically.`
    );
    setEditingContractClient(null);
    setContractDraft(null);
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createClient(uid, {
        companyName,
        accountCode: accountCode || `CLI-${101 + clients.length}`,
        industry,
        contactName,
        contactEmail,
        contactPhone,
        billingCity,
        contractType,
        defaultRevSharePct,
        complianceStandard,
        status: 'Active',
      });
      await onRefresh();
      setShowModal(false);
      setCompanyName('');
      setAccountCode('');
      setContactName('');
      setContactEmail('');
      setContactPhone('');
      setBillingCity('');
    } finally {
      setSaving(false);
    }
  };

  const portalClient = clients.find((c) => c.id === portalClientId) || null;
  const portalProfile = portalClient ? contractMap[portalClient.id] : null;

  const portalData = useMemo(() => {
    if (!portalClient) return null;
    const cOrders = orders.filter((o) => o.clientId === portalClient.id);
    const operationalOrders = cOrders.filter(
      (o) => getOrderDirection(o.orderNumber) !== 'Sales Order'
    );
    const cAssets = assets.filter((a) => a.clientId === portalClient.id);
    const cSettlements = settlements.filter((s) => s.clientId === portalClient.id);
    const totalWeightLbs = cAssets.reduce((sum, a) => sum + (a.weightLbs || 0), 0);
    const totalNetKg =
      Math.round(cAssets.reduce((sum, a) => sum + parseAssetTareAndException(a).netKg, 0) * 10) /
      10;
    const certifiedUnits = cAssets.filter((a) => a.wipeStatus === 'Passed').length;
    const totalPayout = cSettlements.reduce((sum, s) => sum + s.netClientPayout, 0);

    // Group diversion breakdown by Controlled Material Group
    const diversionByGroup = CONTROLLED_MATERIAL_GROUPS.map((grp) => {
      const matched = cAssets.filter((a) => a.manufacturer.includes(grp.code));
      const weightKg =
        Math.round(matched.reduce((s, a) => s + parseAssetTareAndException(a).netKg, 0) * 10) / 10;
      return {
        code: grp.code,
        name: grp.name,
        regulatoryClass: grp.regulatoryClass,
        count: matched.length,
        weightKg,
      };
    }).filter((g) => g.count > 0);

    return {
      cOrders,
      operationalOrders,
      cAssets,
      cSettlements,
      totalWeightLbs,
      totalNetKg,
      certifiedUnits,
      totalPayout,
      diversionByGroup,
    };
  }, [portalClient, orders, assets, settlements]);

  // ============================================================================
  // STAGE 6: CLIENT SELF-SERVICE PORTAL & REPORTING PLAYBOOK PREVIEW
  // ============================================================================
  if (portalClient && portalData && portalProfile) {
    const handleExportClientAuditPack = () => {
      exportToExcel(
        portalData.cAssets.map((a) => {
          const parsed = parseAssetTareAndException(a);
          return {
            'Client Account': portalClient.companyName,
            'Order #': a.orderNumber,
            'Asset Tag': a.assetTag,
            'Serial / Lot #': a.serialNumber,
            'Controlled Group': a.manufacturer,
            'Controlled Item': a.model,
            Grade: a.grade,
            'Gross (kg)': parsed.grossKg ?? '—',
            'Tare (kg)': parsed.tareKg ?? '—',
            'Net (kg)': parsed.netKg,
            Disposition: a.disposition,
            'Wipe Method': a.wipeMethod,
            'Wipe Status': a.wipeStatus,
            'Certificate ID': a.certificateId || 'Pending',
            [`Realized / Est (${organization.currency})`]:
              a.soldPrice > 0 ? a.soldPrice : a.estimatedValue,
          };
        }),
        'Client Audit Pack',
        `${portalClient.accountCode}_Client_Audit_Pack`
      );
    };

    return (
      <div className="space-y-6">
        <div className="bg-[#2A1F38] text-white rounded-lg px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPortalClientId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E2D9EC] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Contracts &amp; Clients
            </button>
            <span className="text-[#5E4B78]">|</span>
            <span className="text-xs font-medium text-[#E2D9EC]">
              Client Reporting Playbook · {portalClient.companyName}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportClientAuditPack}
              disabled={portalData.cAssets.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#4B3862] text-white rounded hover:bg-[#5E4B78] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Client Audit Pack (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white text-slate-900 rounded hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Compliance Pack
            </button>
          </div>
        </div>

        {/* Branded Client Portal Header */}
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <p className="text-xs font-semibold text-[#4B3862]">
                {organization.companyName} · Client Sustainability, SLA &amp; Chain-of-Custody Portal
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                {portalClient.companyName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Account {portalClient.accountCode} · {portalProfile.commercialModel} · Rate Card:{' '}
                {portalProfile.rateCardName} · Standard: {portalClient.complianceStandard}
              </p>
            </div>
            <div className="text-right text-xs text-slate-500">
              <div className="font-semibold text-slate-800">{organization.facilityName}</div>
              <div>{organization.certifications.join(' · ') || 'AS/NZS 5377 · R2v3 Processor'}</div>
              <div className="font-mono text-[11px] text-slate-500 mt-1">
                SLA Targets: Audit {portalProfile.slaAuditDays}d · COD {portalProfile.slaCodDays}d ·
                Settlement {portalProfile.slaSettlementDays}d
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-6 pt-5">
            <div>
              <p className="text-xs text-slate-500">Active &amp; Completed Orders</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
                {portalData.operationalOrders.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {portalData.cOrders.length - portalData.operationalOrders.length} originating Sales Orders
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Net Landfill Diversion</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
                {portalData.totalNetKg.toLocaleString('en-AU', { maximumFractionDigits: 1 })} kg
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Verified gross-less-tare net weight
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Certified Data Destruction</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
                {portalData.certifiedUnits} / {portalData.cAssets.length} units
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">AS/NZS 5377 &amp; NIST 800-88</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Approved Settlement Value</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
                {formatMoney(portalData.totalPayout, organization.currency)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {portalData.cSettlements.length} published statements
              </p>
            </div>
          </div>
        </div>

        {/* Client Chain-of-Custody Orders & Live SLA Turnaround */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Live Order Chain-of-Custody &amp; Turnaround SLA Tracker
            </h3>
            <span className="text-xs text-slate-500">
              Contractual turnaround tracked from collection date
            </span>
          </div>
          {portalData.cOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No projects logged for this account yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-6">Order #</th>
                    <th className="py-2.5 px-4">Type &amp; Service</th>
                    <th className="py-2.5 px-4">Current Stage</th>
                    <th className="py-2.5 px-4">SLA Turnaround Status</th>
                    <th className="py-2.5 px-4 text-right">Received / Expected</th>
                    <th className="py-2.5 px-6 text-right">Diverted Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {portalData.cOrders.map((ord) => {
                    const sla = computeOrderSlaStatus(ord, portalProfile);
                    const dir = getOrderDirection(ord.orderNumber);
                    return (
                      <tr key={ord.id}>
                        <td className="py-3 px-6 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {ord.orderNumber}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          <span className="font-medium text-slate-900">{dir}</span> · {ord.serviceType}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{ord.stage}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {dir === 'Sales Order' ? (
                            <span className="text-slate-500">Commercial SO (Awaiting Dispatch)</span>
                          ) : sla.status === 'Completed' ? (
                            <span className="text-emerald-700 font-semibold">
                              Completed · Within SLA
                            </span>
                          ) : sla.status === 'Breached' ? (
                            <span className="text-red-700 font-semibold">
                              Breached · {sla.activeMilestone} (+{Math.abs(sla.daysRemaining)}d)
                            </span>
                          ) : sla.status === 'Due Soon' ? (
                            <span className="text-amber-700 font-semibold">
                              Due Soon · {sla.activeMilestone} ({sla.daysRemaining}d left)
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-medium">
                              On Track · {sla.activeMilestone} ({sla.daysRemaining}d left)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {ord.receivedUnitCount} / {ord.expectedUnitCount}
                        </td>
                        <td className="py-3 px-6 text-right font-mono tabular-nums">
                          {formatWeight(ord.totalWeightLbs, organization.weightUnit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Diversion Breakdown + Approved Settlements Split */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Diversion by Controlled Material Group */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Material Diversion by Controlled Group (AS/NZS 5377)
              </h3>
            </div>
            {portalData.diversionByGroup.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No controlled material streams processed yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">Material Group</th>
                    <th className="py-2.5 px-4 text-right">Lots / Units</th>
                    <th className="py-2.5 px-5 text-right">Net Weight (kg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {portalData.diversionByGroup.map((g) => (
                    <tr key={g.code}>
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900">{g.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {g.code} · {g.regulatoryClass}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {g.count}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {g.weightKg.toFixed(1)} kg
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Published Settlement Statements */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Published Client Settlement Statements
              </h3>
            </div>
            {portalData.cSettlements.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No finalized settlement statements published yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">Settlement #</th>
                    <th className="py-2.5 px-4">Order</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Net Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {portalData.cSettlements.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-5 font-mono font-semibold text-slate-900">
                        {s.settlementNumber}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{s.orderNumber}</td>
                      <td className="py-3 px-4 text-slate-700">{s.status}</td>
                      <td
                        className={`py-3 px-5 text-right font-mono tabular-nums font-bold ${
                          s.netClientPayout >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatMoney(s.netClientPayout, organization.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Certified Serialized Assets & Certificates */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Serialized Asset Manifest &amp; Certificates of Destruction / Recycling
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" />
              {portalData.certifiedUnits} Certified Units
            </span>
          </div>
          {portalData.cAssets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No serialized assets audited for this account yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-6">Serial / Lot #</th>
                    <th className="py-2.5 px-4">Controlled Material / Asset</th>
                    <th className="py-2.5 px-4 text-right">Net Weight</th>
                    <th className="py-2.5 px-4">Disposition</th>
                    <th className="py-2.5 px-4">Sanitization / Destruction</th>
                    <th className="py-2.5 px-6">Certificate #</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {portalData.cAssets.map((a) => {
                    const parsed = parseAssetTareAndException(a);
                    return (
                      <tr key={a.id}>
                        <td className="py-3 px-6 font-mono font-semibold text-slate-900">
                          {a.serialNumber}
                        </td>
                        <td className="py-3 px-4 text-slate-800">{a.model}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {parsed.netKg.toFixed(1)} kg
                        </td>
                        <td className="py-3 px-4 text-slate-700">{a.disposition}</td>
                        <td
                          className={`py-3 px-4 font-semibold ${
                            a.wipeStatus === 'Passed'
                              ? 'text-emerald-700'
                              : a.wipeStatus === 'Failed'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {a.wipeStatus} · {a.wipeMethod}
                        </td>
                        <td className="py-3 px-6 font-mono text-slate-700">
                          {a.certificateId || 'Pending'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // STAGE 1: CLIENTS, CONTRACTS, RATE CARDS & SLA ENGINE
  // ============================================================================
  return (
    <div className="space-y-5">
      {/* Stage 1 Flow Header */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#4B3862]">
            Stage 1 of Left-to-Right Flow · Commercial Agreements, Locked SKU Rate Cards &amp; SLA Clocks
          </p>
          <p className="text-xs text-slate-600 mt-1">
            Configure each client’s commercial model (Revenue Share, Fee-for-Service, Outright Purchase, or Hybrid), locked Controlled SKU rates, grading devaluation %, and turnaround SLA deadlines here. Every new <strong>Sales Order (SO-)</strong>, <strong>Dock Receipt</strong>, and <strong>6-Step Settlement</strong> inherits these terms automatically.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={clients.length === 0}
            onClick={() =>
              exportToExcel(
                clients.map((c) => {
                  const prof = contractMap[c.id];
                  return {
                    'Account Code': c.accountCode,
                    'Company Name': c.companyName,
                    Industry: c.industry,
                    'Commercial Model': prof?.commercialModel || c.contractType,
                    'Rate Card': prof?.rateCardName || 'Standard FY26',
                    'Rev Share %': prof?.revSharePct ?? c.defaultRevSharePct,
                    'Logistics Fee': prof?.logisticsFlatFee ?? organization.defaultLogisticsFee,
                    'Audit SLA (Days)': prof?.slaAuditDays ?? 3,
                    'COD SLA (Days)': prof?.slaCodDays ?? 7,
                    'Settlement SLA (Days)': prof?.slaSettlementDays ?? 15,
                    'Compliance Standard': c.complianceStandard,
                    Status: c.status,
                  };
                }),
                'Client Contracts & SLAs',
                `${organization.workspaceCode}_Contracts_SLAs`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Contracts (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              setDefaultRevSharePct(organization.defaultRevSharePct);
              setShowModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Client &amp; Contract
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-xs text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{savedNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSavedNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {clients.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-800">No enterprise clients added yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Add your first corporate client with their commercial contract model, locked SKU rate card, and SLA turnaround clocks.
            </p>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Client
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Client Account</th>
                  <th className="py-2.5 px-4">Commercial Model &amp; Rate Card</th>
                  <th className="py-2.5 px-4">Turnaround SLAs (Audit / COD / Stl)</th>
                  <th className="py-2.5 px-4 text-right">Rev Share / Fees</th>
                  <th className="py-2.5 px-4 text-right">Orders</th>
                  <th className="py-2.5 px-5 text-right">Contract &amp; Client Portal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {clients.map((c) => {
                  const prof = contractMap[c.id];
                  const clientOrders = orders.filter((o) => o.clientId === c.id);
                  const breachedCount = clientOrders.filter(
                    (o) =>
                      getOrderDirection(o.orderNumber) !== 'Sales Order' &&
                      computeOrderSlaStatus(o, prof).status === 'Breached'
                  ).length;

                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900">{c.companyName}</div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono">{c.accountCode}</span> · {c.industry}
                          {c.billingCity ? ` · ${c.billingCity}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900">
                          {prof.commercialModel} · {c.complianceStandard}
                        </div>
                        <div className="text-[11px] text-slate-500">{prof.rateCardName}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-800">
                          <Clock className="w-3.5 h-3.5 text-[#4B3862]" />
                          {prof.slaAuditDays}d / {prof.slaCodDays}d / {prof.slaSettlementDays}d
                        </div>
                        {breachedCount > 0 ? (
                          <div className="text-[11px] text-red-700 font-medium flex items-center gap-1 mt-0.5">
                            <AlertTriangle className="w-3 h-3" />
                            {breachedCount} active order SLA overdue
                          </div>
                        ) : (
                          <div className="text-[11px] text-emerald-700 mt-0.5">
                            All active SLAs nominal
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{prof.revSharePct}% share</div>
                        <div className="text-[11px] text-slate-500">
                          Log {formatMoney(prof.logisticsFlatFee, organization.currency)} · Wipe $
                          {prof.erasureFeePerUnit}/u
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {clientOrders.length}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openContractEditor(c)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#4B3862] bg-[#FAF6FF] border border-[#CFC6D9] rounded hover:border-[#4B3862] cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            Rate Card &amp; SLA
                          </button>
                          <button
                            type="button"
                            onClick={() => setPortalClientId(c.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded hover:border-slate-900 cursor-pointer"
                          >
                            Client Portal
                            <ExternalLink className="w-3 h-3" />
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

      {/* Contract, Controlled SKU Rate Card & SLA Editor Modal */}
      {editingContractClient && contractDraft && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-[#FAF6FF]">
              <div>
                <h3 className="font-display text-sm font-bold text-[#2A1F38]">
                  Contract Terms, Controlled SKU Rate Card &amp; SLA Clocks —{' '}
                  {editingContractClient.companyName}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Account {editingContractClient.accountCode} · Rates are locked strictly to pre-configured Controlled Material SKUs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingContractClient(null);
                  setContractDraft(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveContractProfile} className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Commercial Model
                  </label>
                  <select
                    value={contractDraft.commercialModel}
                    onChange={(e) =>
                      setContractDraft({
                        ...contractDraft,
                        commercialModel: e.target.value as CommercialModel,
                      })
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {COMMERCIAL_MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Rate Card Schedule Name
                  </label>
                  <input
                    type="text"
                    required
                    value={contractDraft.rateCardName}
                    onChange={(e) =>
                      setContractDraft({ ...contractDraft, rateCardName: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {/* Financial & SLA Parameters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client Rev Share (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={contractDraft.revSharePct}
                    onChange={(e) =>
                      setContractDraft({ ...contractDraft, revSharePct: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Flat Logistics ({organization.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={contractDraft.logisticsFlatFee}
                    onChange={(e) =>
                      setContractDraft({
                        ...contractDraft,
                        logisticsFlatFee: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lot Processing Fee
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={contractDraft.processingFeePerLot}
                    onChange={(e) =>
                      setContractDraft({
                        ...contractDraft,
                        processingFeePerLot: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Erasure Fee / Unit
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={contractDraft.erasureFeePerUnit}
                    onChange={(e) =>
                      setContractDraft({
                        ...contractDraft,
                        erasureFeePerUnit: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {/* SLA Turnaround Clocks & Grade Devaluations */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div>
                  <p className="text-xs font-semibold text-slate-800 mb-2">
                    Contractual SLA Turnaround Clocks (Days from Pickup)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Audit SLA</label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={contractDraft.slaAuditDays}
                        onChange={(e) =>
                          setContractDraft({
                            ...contractDraft,
                            slaAuditDays: Number(e.target.value),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">COD SLA</label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={contractDraft.slaCodDays}
                        onChange={(e) =>
                          setContractDraft({
                            ...contractDraft,
                            slaCodDays: Number(e.target.value),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Settlement</label>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={contractDraft.slaSettlementDays}
                        onChange={(e) =>
                          setContractDraft({
                            ...contractDraft,
                            slaSettlementDays: Number(e.target.value),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-800 mb-2">
                    Grading Devaluation % vs. Grade A Baseline (Step 3 Settlement)
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {ASSET_GRADES.map((g) => (
                      <div key={g}>
                        <label className="block text-[11px] text-slate-500 mb-1 truncate">
                          {g.replace(' / Harvest', '')}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={contractDraft.gradeDevaluationPct[g]}
                          onChange={(e) =>
                            setContractDraft({
                              ...contractDraft,
                              gradeDevaluationPct: {
                                ...contractDraft.gradeDevaluationPct,
                                [g]: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Locked Controlled Master Item SKU Rate Card */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Controlled Material SKU Rate Card ({organization.currency})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Use positive numbers for buyback/recovery credits and negative numbers (e.g. -0.30) for client recycling gate fees.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      exportToExcel(
                        CONTROLLED_MASTER_ITEMS.map((item) => ({
                          Client: editingContractClient.companyName,
                          'Rate Card': contractDraft.rateCardName,
                          'Material Group': item.groupName,
                          'SKU Code': item.skuCode,
                          'Controlled Item': item.itemName,
                          UOM: item.uom,
                          [`Contracted Rate (${organization.currency})`]:
                            contractDraft.skuRates[item.skuCode] ?? item.defaultRateAud,
                          'Oracle GL Account': item.glNaturalAccount,
                        })),
                        'Client Rate Card',
                        `${editingContractClient.accountCode}_Rate_Card`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3 h-3" />
                    Export Rate Card
                  </button>
                </div>

                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2 px-3">SKU &amp; Group</th>
                        <th className="py-2 px-3">Controlled Material Item</th>
                        <th className="py-2 px-3">UOM</th>
                        <th className="py-2 px-3 text-right">
                          Contracted Rate ({organization.currency})
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {CONTROLLED_MASTER_ITEMS.map((item) => {
                        const rateVal =
                          contractDraft.skuRates[item.skuCode] ?? item.defaultRateAud;
                        return (
                          <tr key={item.skuCode}>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <div className="font-mono font-semibold text-slate-900">
                                {item.skuCode}
                              </div>
                              <div className="text-[10px] text-slate-500">{item.groupCode}</div>
                            </td>
                            <td className="py-2 px-3 text-slate-800">{item.itemName}</td>
                            <td className="py-2 px-3 text-slate-500">{item.uom}</td>
                            <td className="py-2 px-3 text-right">
                              <input
                                type="number"
                                step="0.01"
                                value={rateVal}
                                onChange={(e) =>
                                  setContractDraft({
                                    ...contractDraft,
                                    skuRates: {
                                      ...contractDraft.skuRates,
                                      [item.skuCode]: Number(e.target.value),
                                    },
                                  })
                                }
                                className={`w-24 px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-300 rounded ${
                                  rateVal < 0 ? 'text-red-700' : 'text-emerald-700'
                                }`}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingContractClient(null);
                    setContractDraft(null);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
                >
                  Save Rate Card &amp; SLA Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Client Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Add Enterprise Client Account
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClient} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g., Meridian Health Systems"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Code *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={accountCode}
                    onChange={(e) =>
                      setAccountCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                    }
                    placeholder="MRD-01"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Industry *
                  </label>
                  <input
                    type="text"
                    required
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing City
                  </label>
                  <input
                    type="text"
                    value={billingCity}
                    onChange={(e) => setBillingCity(e.target.value)}
                    placeholder="Sydney, NSW"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary Contact Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact Email *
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

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contract Type
                  </label>
                  <select
                    value={contractType}
                    onChange={(e) => setContractType(e.target.value as ContractType)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {CONTRACT_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Default Rev Share %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={defaultRevSharePct}
                    onChange={(e) => setDefaultRevSharePct(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Wipe Standard
                  </label>
                  <select
                    value={complianceStandard}
                    onChange={(e) => setComplianceStandard(e.target.value as ComplianceStandard)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {COMPLIANCE_STANDARDS.map((cs) => (
                      <option key={cs} value={cs}>
                        {cs}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+61 2 9000 1122"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Create Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
