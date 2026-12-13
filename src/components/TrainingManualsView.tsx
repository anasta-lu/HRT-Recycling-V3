import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardList,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { ErpModule, Organization } from '../types/erp';

interface TrainingManualsViewProps {
  organization: Organization;
  onNavigate: (module: ErpModule) => void;
}

interface SopStep {
  id: string;
  title: string;
  instruction: string;
  complianceNote: string;
  targetModule?: ErpModule;
}

interface SopManual {
  id: string;
  code: string;
  title: string;
  audience: string;
  estimatedMinutes: number;
  standardRef: string;
  summary: string;
  steps: SopStep[];
}

const STORAGE_KEY = 'radicaltg_training_progress_v1';

const MANUALS: SopManual[] = [
  {
    id: 'au-demo-script',
    code: 'DEMO-01',
    title: 'Australian Multi-Warehouse Customer Demo Playbook',
    audience: 'Sales Engineers & Account Executives',
    estimatedMinutes: 15,
    standardRef: 'AS/NZS 5377 · NTCRS · NAID AAA',
    summary:
      'End-to-end 15-minute live walkthrough for prospective Australian enterprise recycling & ITAD customers showcasing Wetherill Park (NSW-WP1), Truganina (VIC-TRG), Berrinba (QLD-BRN), and Rutherford (NSW-RTH) facilities.',
    steps: [
      {
        id: 'demo-1',
        title: '1. Show Multi-Warehouse Footprint & Sales Order (SO → IN/OUT) Flow',
        instruction:
          'Open Warehouses and Sales, IN & OUT Orders to highlight live operations across Wetherill Park (NSW-WP1), Truganina (VIC-TRG), Berrinba (QLD-BRN), and Rutherford (NSW-RTH). Show how every job starts as a Sales Order (SO-) and converts into an Inbound Order (IN-) or Outbound Order (OUT-).',
        complianceNote: 'Confirm AS/NZS 5377, R2v3 & NTCRS certifications are active in Organization Settings.',
        targetModule: 'warehouses',
      },
      {
        id: 'demo-2',
        title: '2. Demonstrate Controlled Item Intake & Locked Oracle COA',
        instruction:
          'Navigate to Receiving & Audit, select an active IN- inbound order (e.g. Tech-Collect ANZRP or Ayonz Pty Ltd), pick a Controlled Material Group and Master SKU (staff cannot enter free-text items), and preview the auto-mapped Oracle 6-Segment COA string.',
        complianceNote: 'Locks every received item to pre-configured Oracle Seg 3 Natural Accounts and Seg 4 Revenue Streams.',
        targetModule: 'receiving',
      },
      {
        id: 'demo-3',
        title: '3. Show AS/NZS 5377 Certificates & Processed Audit Settlements',
        instruction:
          'Open Data Sanitization to preview printable AS/NZS 5377:2013 Certificates of Destruction & Recycling (with kg Net/Gross/Tare summary), then open Client Settlements to inspect the Processed & Audit Settlement Report.',
        complianceNote: 'Failed erasure drives are quarantined automatically until physically shredded.',
        targetModule: 'sanitization',
      },
      {
        id: 'demo-4',
        title: '4. Walk Through AR Handoff, Customer-Issued RCTIs & Oracle 6-Segment GL',
        instruction:
          'Open AR Handoff & Customer RCTIs to show both outbound AR billing drafts (finalized externally in Oracle Fusion / NetSuite / Xero / MYOB) and Customer-Issued RCTIs reconciled against Customer Remittance Advice. Then slice the Oracle GL by Hierarchy Tree and test CVR-01 / CVR-02 controls.',
        complianceNote: 'AR cash collection and AP vendor EFT runs occur strictly in the external accounting ERP.',
        targetModule: 'accounting',
      },
      {
        id: 'demo-5',
        title: '5. Finish with Role Preview & Master Excel Export',
        instruction:
          'Switch to Warehouse Tech or Finance in Team & RBAC to show least-privilege views, then export the 13-sheet Master Excel Workbook (including Controlled Item Catalog) in API & Excel Hub.',
        complianceNote: 'Demonstrates full audit readiness for external ERP imports and client reporting.',
        targetModule: 'integrations',
      },
    ],
  },
  {
    id: 'sop-receiving',
    code: 'SOP-101',
    title: 'AS/NZS 5377 Dock Receiving & Serialized Intake',
    audience: 'Warehouse Techs & Intake Leads',
    estimatedMinutes: 10,
    standardRef: 'AS/NZS 5377 Section 4.2',
    summary:
      'Standard procedure for unloading sealed client transport trucks, verifying manifest unit counts, weighing skids in kg, and tagging every serialized IT asset.',
    steps: [
      {
        id: 'rcv-1',
        title: 'Verify Sealed Manifest & Order Stage',
        instruction:
          'Locate the scheduled pickup in Orders, verify truck seal numbers against SLA notes, and advance the Order stage to Receiving.',
        complianceNote: 'Discrepancies >2% in unit count must be logged in Order SLA notes within 4 hours.',
        targetModule: 'orders',
      },
      {
        id: 'rcv-2',
        title: 'Scan Serial & Assign Warehouse + Bin Location',
        instruction:
          'In Receiving & Audit, choose the destination warehouse (NSW-WP1, VIC-TRG, QLD-BRN, or NSW-RTH), select the Controlled Material Group and Master SKU, grade, weight, and bin code (e.g. WP1-RCV-01).',
        complianceNote: 'Do not group serialized storage-bearing devices into bulk scrap lots.',
        targetModule: 'receiving',
      },
      {
        id: 'rcv-3',
        title: 'Verify Serialized Inventory Ledger',
        instruction:
          'Confirm all scanned units appear under Serialized Inventory with accurate warehouse location and disposition before moving pallets to the erasure lab.',
        complianceNote: 'Maintain physical segregation between Intake Queue and Tested Remarketing Stock.',
        targetModule: 'inventory',
      },
    ],
  },
  {
    id: 'sop-sanitization',
    code: 'SOP-204',
    title: 'NIST 800-88 / Blancco Erasure & Quarantine Protocol',
    audience: 'Compliance Officers & Erasure Techs',
    estimatedMinutes: 12,
    standardRef: 'NIST SP 800-88 Rev 1 · NAID AAA',
    summary:
      'Mandatory workflow for cryptographic/overwrite data sanitization, verifying erasure certificates, and escalating failed drives to physical shredding.',
    steps: [
      {
        id: 'san-1',
        title: 'Select Approved Erasure Method per Client Contract',
        instruction:
          'Check client compliance standard (NIST 800-88 Purge for Healthcare, DoD 5220.22-M for Banking) and execute Blancco or BitRaser wipe.',
        complianceNote: 'Never downgrade erasure tier without signed client risk waiver.',
        targetModule: 'sanitization',
      },
      {
        id: 'san-2',
        title: 'Record Pass Result & Generate COD',
        instruction:
          'Mark verified assets as Passed to auto-issue a unique Certificate ID (COD-AU-XXXX). Preview and print the Certificate of Destruction for the client portal.',
        complianceNote: 'COD records are retained for a minimum of 7 years under Australian compliance.',
        targetModule: 'sanitization',
      },
      {
        id: 'san-3',
        title: 'Quarantine & Physical Destruction Escalation',
        instruction:
          'If a drive fails sector verification, mark Wipe Status as Failed (auto-Quarantine) and transfer the unit to the QLD-BRN secure shredding vault.',
        complianceNote: 'Record physical shred witness confirmation before changing disposition to Downstream Recycle.',
        targetModule: 'warehouses',
      },
    ],
  },
  {
    id: 'sop-transfers',
    code: 'SOP-302',
    title: 'Inter-Warehouse Asset Transfers (SYD / MEL / BNE)',
    audience: 'Operations Managers & Logistics',
    estimatedMinutes: 8,
    standardRef: 'ISO 14001 Chain of Custody',
    summary:
      'Controlling serialized hardware transfers between Australian depots for specialized testing, enterprise remarketing consolidation, or regional shredding.',
    steps: [
      {
        id: 'trf-1',
        title: 'Review Facility Capacity & Stock Levels',
        instruction:
          'Inspect pallet utilization and asset counts across NSW-WP1, VIC-TRG, QLD-BRN, and NSW-RTH in Multi-Warehouse Operations.',
        complianceNote: 'Ensure receiving depot has active status and available quarantine or stock bins.',
        targetModule: 'warehouses',
      },
      {
        id: 'trf-2',
        title: 'Execute Serialized Warehouse Transfer',
        instruction:
          'Use the Inter-Warehouse Asset Transfer form to select the serialized asset, destination warehouse code, and new receiving bin location.',
        complianceNote: 'Log interstate linehaul freight invoices in AP Bills tagged to the receiving warehouse.',
        targetModule: 'ap',
      },
    ],
  },
  {
    id: 'sop-finance',
    code: 'SOP-405',
    title: 'Australian GST AR/AP & Dimensional General Ledger Close',
    audience: 'Finance Controllers & Accountants',
    estimatedMinutes: 15,
    standardRef: 'ATO BAS · AASB Double-Entry',
    summary:
      'Monthly close workflow covering AR Billing Drafts and AP Cost Accruals originated in Radical TG, exported with Oracle 6-Segment COA strings, and finalized externally in Oracle Fusion, NetSuite, Xero, or MYOB.',
    steps: [
      {
        id: 'fin-1',
        title: 'Originate AR Billing Drafts & Reconcile Customer-Issued RCTIs',
        instruction:
          'In AR Handoff & Customer RCTIs, export our outbound billing drafts (.xlsx) to Oracle Fusion / NetSuite / Xero / MYOB, and switch to the Customer-Issued RCTIs tab to log buyer-raised RCTIs and reconcile them against Customer Remittance Advice & bank EFT dates.',
        complianceNote: 'Cash receipts and customer remittance matching are finalized strictly in the external accounting ERP.',
        targetModule: 'ar',
      },
      {
        id: 'fin-2',
        title: 'Originate AP Cost Accruals & Export to External ERP',
        instruction:
          'Enter downstream recycler and freight cost accruals in AP Accrual Handoff tagged to NSW-WP1 / VIC-TRG / QLD-BRN / NSW-RTH, export the batch (.xlsx), and log the external ERP voucher reference once approved.',
        complianceNote: 'Vendor EFT payment runs occur strictly in Oracle Fusion, NetSuite, Xero, or MYOB.',
        targetModule: 'ap',
      },
      {
        id: 'fin-3',
        title: 'Review Oracle 6-Segment P&L, Hierarchy Trees & CVR Controls',
        instruction:
          'In Oracle COA & Master Items, slice P&L by Oracle Hierarchy Tree (All NSW Operations, All Recycling Plants, Corporate & Support) and export 6-segment balanced journals via API & Excel Hub.',
        complianceNote: 'CVR-01 and CVR-02 prevent invalid Cost Center / Natural Account postings before export.',
        targetModule: 'accounting',
      },
    ],
  },
];

export const TrainingManualsView: React.FC<TrainingManualsViewProps> = ({
  organization,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string>(MANUALS[0].id);
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(completedSteps));
    } catch {
      // Ignore storage quota errors
    }
  }, [completedSteps]);

  const activeManual = MANUALS.find((m) => m.id === selectedId) || MANUALS[0];

  const totalSteps = MANUALS.reduce((sum, m) => sum + m.steps.length, 0);
  const completedCount = MANUALS.reduce(
    (sum, m) => sum + m.steps.filter((s) => completedSteps[s.id]).length,
    0
  );
  const completionPct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;

  const toggleStep = (stepId: string) => {
    setCompletedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  };

  const resetProgress = () => {
    setCompletedSteps({});
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F38] tracking-tight">
            Training Hub, SOP Manuals &amp; Customer Demo Scripts
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Standard Operating Procedures and interactive checklists for {organization.companyName} ({organization.currency} / {organization.weightUnit}).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetProgress}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#475569] bg-white border border-[#E2E8F0] rounded hover:bg-[#FAF6FF] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Checklist
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#2A1F38] rounded hover:bg-[#3A2C4E] whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Active SOP Manual
          </button>
        </div>
      </div>

      {/* Progress Overview */}
      <div className="bg-white border border-[#E2E8F0] rounded p-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#2A1F38]">
            <ClipboardList className="w-4 h-4 text-[#4B3862]" />
            <span>Staff Onboarding &amp; Demo Walkthrough Completion</span>
          </div>
          <span className="text-xs font-mono font-bold text-[#2A1F38] tabular-nums">
            {completedCount} / {totalSteps} steps ({completionPct}%)
          </span>
        </div>
        <div className="w-full h-2 bg-[#E2E8F0] rounded overflow-hidden">
          <div
            className="h-full bg-[#4B3862] transition-all"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Main Split: Manual Library + Printable SOP Document */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-2 no-print">
          {MANUALS.map((manual) => {
            const done = manual.steps.filter((s) => completedSteps[s.id]).length;
            const isSelected = manual.id === activeManual.id;
            return (
              <button
                key={manual.id}
                type="button"
                onClick={() => setSelectedId(manual.id)}
                className={`w-full text-left p-4 bg-white border rounded transition-colors ${
                  isSelected
                    ? 'border-[#4B3862] ring-1 ring-[#4B3862]/20'
                    : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                  <span className="font-bold text-[#4B3862]">{manual.code}</span>
                  <span>
                    {done}/{manual.steps.length} done · {manual.estimatedMinutes} min
                  </span>
                </div>
                <h2 className="text-sm font-bold text-[#2A1F38] mt-1">{manual.title}</h2>
                <p className="text-xs text-[#64748B] mt-1">{manual.audience}</p>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded p-6">
          <div className="border-b border-[#E2E8F0] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#64748B]">
              <span className="font-bold text-[#4B3862]">
                {activeManual.code} · {organization.companyName}
              </span>
              <span>Standard: {activeManual.standardRef}</span>
            </div>
            <h2 className="text-lg font-bold text-[#2A1F38] mt-1.5 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#2A1F38] shrink-0" />
              {activeManual.title}
            </h2>
            <p className="text-sm text-[#475569] mt-2 leading-relaxed">{activeManual.summary}</p>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#64748B]">
              <span>
                <strong className="text-[#2A1F38]">Target Role:</strong> {activeManual.audience}
              </span>
              <span>
                <strong className="text-[#2A1F38]">Est. Time:</strong> {activeManual.estimatedMinutes} mins
              </span>
              <span>
                <strong className="text-[#2A1F38]">Workspace:</strong> {organization.workspaceCode}
              </span>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {activeManual.steps.map((step) => {
              const checked = Boolean(completedSteps[step.id]);
              return (
                <div
                  key={step.id}
                  className={`p-4 border rounded transition-colors ${
                    checked
                      ? 'bg-[#F0FDF4] border-[#BBF7D0]'
                      : 'bg-[#FAF6FF] border-[#E2E8F0]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleStep(step.id)}
                      className="flex items-start gap-3 text-left flex-1"
                    >
                      {checked ? (
                        <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-[#94A3B8] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <h3
                          className={`text-sm font-bold ${
                            checked ? 'text-[#065F46] line-through' : 'text-[#2A1F38]'
                          }`}
                        >
                          {step.title}
                        </h3>
                        <p className="text-xs text-[#334155] mt-1 leading-relaxed">
                          {step.instruction}
                        </p>
                        <p className="text-[11px] font-medium text-[#64748B] mt-2">
                          <strong className="text-[#2A1F38]">Audit / Compliance Control:</strong>{' '}
                          {step.complianceNote}
                        </p>
                      </div>
                    </button>
                    {step.targetModule && (
                      <button
                        type="button"
                        onClick={() => onNavigate(step.targetModule!)}
                        className="no-print inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#2A1F38] bg-white border border-[#CBD5E1] rounded hover:border-[#2A1F38] whitespace-nowrap shrink-0"
                      >
                        Open Module
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
