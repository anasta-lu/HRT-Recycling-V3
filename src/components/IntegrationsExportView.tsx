import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  Link2,
  Webhook,
} from 'lucide-react';
import {
  buildOracleAccountString,
  CONTROLLED_MASTER_ITEMS,
  Organization,
} from '../types/erp';
import { WorkspaceDataset } from '../lib/erpService';
import { exportMasterWorkbook, exportToExcel, exportToJson } from '../lib/exportUtils';

interface IntegrationsExportViewProps {
  organization: Organization;
  dataset: WorkspaceDataset;
}

type EntityKey = keyof WorkspaceDataset;

interface EntityDescriptor {
  key: EntityKey;
  label: string;
  endpoint: string;
  description: string;
}

const ENTITIES: EntityDescriptor[] = [
  { key: 'warehouses', label: 'Warehouses', endpoint: '/api/v1/warehouses', description: 'Multi-site facility directory and pallet capacity' },
  { key: 'clients', label: 'Clients (CRM)', endpoint: '/api/v1/clients', description: 'Enterprise ITAD client accounts and SLA contracts' },
  { key: 'orders', label: 'ITAD Orders', endpoint: '/api/v1/orders', description: 'Chain-of-custody pickup manifests and lifecycle stages' },
  { key: 'assets', label: 'Serialized Assets', endpoint: '/api/v1/assets', description: 'Per-serial inventory, warehouse bins, Blancco CODs, valuations' },
  { key: 'salesOrders', label: 'Sales Orders', endpoint: '/api/v1/sales-orders', description: 'Remarketing B2B and marketplace sales fulfillment' },
  { key: 'settlements', label: 'Settlements', endpoint: '/api/v1/settlements', description: 'Revenue-share waterfalls and net client payouts' },
  { key: 'arInvoices', label: 'AR Invoices', endpoint: '/api/v1/ar-invoices', description: 'GST tax invoices, balances, and payment receipts' },
  { key: 'vendors', label: 'AP Vendors', endpoint: '/api/v1/vendors', description: 'Downstream recyclers, smelters, and freight carriers' },
  { key: 'apBills', label: 'AP Bills', endpoint: '/api/v1/ap-bills', description: 'Vendor bills with warehouse cost allocation and GST credits' },
  { key: 'glAccounts', label: 'Chart of Accounts', endpoint: '/api/v1/gl-accounts', description: 'Flexible Chart of Accounts with AU GST tax codes' },
  { key: 'journalEntries', label: 'Dimensional Journals', endpoint: '/api/v1/journal-entries', description: 'Double-entry GL lines tagged with Warehouse, Dept, Stream & Client' },
  { key: 'teamMembers', label: 'Team & RBAC', endpoint: '/api/v1/team-members', description: 'Role assignments and warehouse access scopes' },
];

const CONNECTOR_SPECS = [
  {
    name: 'Oracle Fusion / NetSuite / Xero / MYOB Handoff',
    protocol: '6-Segment Journal & AR/AP Batch XLSX',
    direction: 'Outbound Finance Finalization',
    payload: 'AR Billing Drafts, AP Cost Accruals, and Oracle 6-Segment COA Journals originated in Radical TG and finalized externally',
  },
  {
    name: 'Blancco Management Console',
    protocol: 'REST Webhook (POST /api/v1/erasure-callback)',
    direction: 'Inbound Compliance',
    payload: 'Matches serialNumber to update wipeStatus, wipeTool, and immutable COD certificateId',
  },
  {
    name: 'eBay Enterprise / BrokerBin Feed',
    protocol: 'Scheduled REST Sync / Excel Upload',
    direction: 'Outbound Remarketing',
    payload: 'Publishes Grade A/B passed-erasure stock and pulls settled salesOrders',
  },
  {
    name: 'Power BI / Looker Studio ETL',
    protocol: 'JSON API / Master XLSX Workbook',
    direction: 'Outbound Analytics',
    payload: 'Full 12-table multi-warehouse operational and dimensional P&L extract',
  },
];

function stripTimestamps<T extends Record<string, unknown>>(rows: T[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const clean: Record<string, unknown> = {};
    Object.entries(row).forEach(([k, v]) => {
      if (k === 'createdAt' || k === 'updatedAt') return;
      clean[k] = v;
    });
    return clean;
  });
}

export const IntegrationsExportView: React.FC<IntegrationsExportViewProps> = ({
  organization,
  dataset,
}) => {
  const [selectedEntity, setSelectedEntity] = useState<EntityKey>('assets');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedDescriptor = useMemo(
    () => ENTITIES.find((e) => e.key === selectedEntity) || ENTITIES[0],
    [selectedEntity]
  );

  const cleanEntityRows = useMemo(
    () => stripTimestamps(dataset[selectedEntity] as unknown as Record<string, unknown>[]),
    [dataset, selectedEntity]
  );

  const apiEnvelope = useMemo(
    () => ({
      apiVersion: '2026-01',
      workspaceCode: organization.workspaceCode,
      companyName: organization.companyName,
      currency: organization.currency,
      taxId: organization.taxId || '',
      endpoint: selectedDescriptor.endpoint,
      recordCount: cleanEntityRows.length,
      exportedAt: new Date().toISOString(),
      data: cleanEntityRows,
    }),
    [organization, selectedDescriptor, cleanEntityRows]
  );

  const totalRecords = useMemo(
    () =>
      ENTITIES.reduce((sum, ent) => sum + dataset[ent.key].length, 0),
    [dataset]
  );

  const handleExportMasterWorkbook = () => {
    const sheets = [
      ...ENTITIES.map((ent) => ({
        name: ent.label,
        rows: stripTimestamps(dataset[ent.key] as unknown as Record<string, unknown>[]),
      })),
      {
        name: 'Controlled Item Catalog',
        rows: CONTROLLED_MASTER_ITEMS.map((item) => ({
          'SKU Code': item.skuCode,
          'Group Code': item.groupCode,
          'Material Group': item.groupName,
          'Item Name': item.itemName,
          'Asset Category': item.assetCategory,
          UOM: item.uom,
          'Ref Rate (AUD)': item.defaultRateAud,
          'Default Weight (kg)': item.defaultWeightKg,
          'Locked Oracle Natural Account': item.glNaturalAccount,
          'Locked Oracle Revenue Stream': item.glRevenueStream,
          'Default Grade': item.defaultGrade,
          'Default Wipe Method': item.defaultWipeMethod,
        })),
      },
    ];
    exportMasterWorkbook(
      sheets,
      `${organization.workspaceCode}_Master_ERP_Workbook_${new Date().toISOString().slice(0, 10)}`
    );
  };

  const handleExportExternalErpJournals = () => {
    const rows: Record<string, unknown>[] = [];
    dataset.journalEntries.forEach((je) => {
      const debitAcc = dataset.glAccounts.find((a) => je.debitAccount.startsWith(a.accountCode));
      const creditAcc = dataset.glAccounts.find((a) => je.creditAccount.startsWith(a.accountCode));
      const debitOracleStr = buildOracleAccountString({
        costCenterLabel: je.dimDepartment,
        naturalAccountLabel: je.debitAccount,
        streamLabel: je.dimStream,
        clientOrIcCode: je.dimClientCode,
      });
      const creditOracleStr = buildOracleAccountString({
        costCenterLabel: je.dimDepartment,
        naturalAccountLabel: je.creditAccount,
        streamLabel: je.dimStream,
        clientOrIcCode: je.dimClientCode,
      });
      rows.push({
        '*Narration': je.description,
        '*Date': je.entryDate,
        Reference: `${je.entryNumber} / ${je.reference}`,
        'Oracle 6-Segment COA': debitOracleStr,
        '*AccountCode': debitAcc?.accountCode || je.debitAccount.split(' ')[0],
        'Account Name': je.debitAccount,
        '*TaxRate': debitAcc?.taxCode || 'BAS Excluded',
        'TrackingName1 (Warehouse)': je.dimWarehouse,
        'TrackingName2 (Cost Center)': je.dimDepartment,
        'TrackingName3 (Revenue Stream)': je.dimStream,
        'Client Code': je.dimClientCode,
        Debit: je.amount,
        Credit: 0,
      });
      rows.push({
        '*Narration': je.description,
        '*Date': je.entryDate,
        Reference: `${je.entryNumber} / ${je.reference}`,
        'Oracle 6-Segment COA': creditOracleStr,
        '*AccountCode': creditAcc?.accountCode || je.creditAccount.split(' ')[0],
        'Account Name': je.creditAccount,
        '*TaxRate': creditAcc?.taxCode || 'BAS Excluded',
        'TrackingName1 (Warehouse)': je.dimWarehouse,
        'TrackingName2 (Cost Center)': je.dimDepartment,
        'TrackingName3 (Revenue Stream)': je.dimStream,
        'Client Code': je.dimClientCode,
        Debit: 0,
        Credit: je.amount,
      });
    });
    exportToExcel(
      rows,
      'Oracle_ERP_Journals',
      `${organization.workspaceCode}_Oracle_NetSuite_Xero_MYOB_Journals`
    );
  };

  const handleExportSelectedExcel = () => {
    exportToExcel(
      cleanEntityRows,
      selectedDescriptor.label,
      `${organization.workspaceCode}_${selectedDescriptor.key}`
    );
  };

  const handleExportSelectedJson = () => {
    exportToJson(apiEnvelope, `${organization.workspaceCode}_${selectedDescriptor.key}_api`);
  };

  const handleExportFullJson = () => {
    const fullPayload = {
      apiVersion: '2026-01',
      workspace: {
        companyName: organization.companyName,
        workspaceCode: organization.workspaceCode,
        currency: organization.currency,
        weightUnit: organization.weightUnit,
        taxId: organization.taxId || '',
        taxRatePct: organization.taxRatePct ?? 10,
        certifications: organization.certifications,
      },
      exportedAt: new Date().toISOString(),
      collections: Object.fromEntries(
        ENTITIES.map((ent) => [
          ent.key,
          stripTimestamps(dataset[ent.key] as unknown as Record<string, unknown>[]),
        ])
      ),
    };
    exportToJson(fullPayload, `${organization.workspaceCode}_Full_ERP_API_Snapshot`);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(apiEnvelope, null, 2));
      setCopiedKey(selectedEntity);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard may be restricted in some iframe contexts; download remains available.
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F38] tracking-tight">
            API Integrations &amp; Universal Excel Export Hub
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Download native multi-sheet Excel workbooks, Xero/MYOB journal templates, and clean REST JSON payloads for every ERP table.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportFullJson}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#2A1F38] bg-white border border-[#E2E8F0] rounded hover:bg-[#FAF6FF] whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            Export Full JSON Snapshot
          </button>
          <button
            type="button"
            onClick={handleExportMasterWorkbook}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded hover:bg-[#3A2A4F] whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Master Excel Workbook ({ENTITIES.length + 1} Sheets)
          </button>
        </div>
      </div>

      {/* Quick Export Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Master Workbook
              </span>
              <FileSpreadsheet className="w-4 h-4 text-[#047857]" />
            </div>
            <h2 className="text-sm font-bold text-[#2A1F38] mt-2">
              All {ENTITIES.length} Tables + Controlled Item Catalog (.xlsx)
            </h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Combines Warehouses, Clients, IN-/OUT- Orders, Serialized Assets, Sales, Settlements, AR/AP Handoff Queues, Oracle COA, Dimensional Journals, RBAC Team, and the 14 Controlled Master SKUs ({totalRecords + CONTROLLED_MASTER_ITEMS.length} rows).
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportMasterWorkbook}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#2A1F38] rounded hover:bg-[#3A2C4E]"
          >
            <Download className="w-3.5 h-3.5" />
            Download Master .xlsx
          </button>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                External ERP Finance Handoff
              </span>
              <Link2 className="w-4 h-4 text-[#0284C7]" />
            </div>
            <h2 className="text-sm font-bold text-[#2A1F38] mt-2">
              Oracle / NetSuite / Xero / MYOB Journal Import (.xlsx)
            </h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Balanced double-entry rows pre-mapped with Oracle 6-Segment COA strings (Entity·CostCenter·Account·Stream·IC·Future), AU GST codes, and Warehouse tracking.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportExternalErpJournals}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#2A1F38] bg-[#FAF6FF] border border-[#CBD5E1] rounded hover:bg-[#F1F5F9]"
          >
            <Download className="w-3.5 h-3.5" />
            Download External ERP .xlsx ({dataset.journalEntries.length * 2} lines)
          </button>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                REST API / BI ETL
              </span>
              <Database className="w-4 h-4 text-[#4B3862]" />
            </div>
            <h2 className="text-sm font-bold text-[#2A1F38] mt-2">
              Normalized JSON API Snapshot
            </h2>
            <p className="text-xs text-[#475569] mt-1 leading-relaxed">
              Schema-validated JSON bundle with workspace metadata, ABN/GST settings, and all 12 relational collections ready for Power BI, Python ETL, or external webhooks.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportFullJson}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#2A1F38] bg-[#FAF6FF] border border-[#CBD5E1] rounded hover:bg-[#F1F5F9]"
          >
            <Code2 className="w-3.5 h-3.5" />
            Download Full .json
          </button>
        </div>
      </div>

      {/* Live API Schema & Entity Exporter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#FAF6FF]">
            <h2 className="text-sm font-semibold text-[#2A1F38]">ERP Data Entities ({ENTITIES.length})</h2>
            <p className="text-xs text-[#64748B]">Select a table to inspect REST JSON or export Excel.</p>
          </div>
          <div className="divide-y divide-[#E2E8F0] max-h-[460px] overflow-y-auto">
            {ENTITIES.map((ent) => {
              const count = dataset[ent.key].length;
              const isSelected = selectedEntity === ent.key;
              return (
                <button
                  key={ent.key}
                  type="button"
                  onClick={() => setSelectedEntity(ent.key)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between transition-colors ${
                    isSelected ? 'bg-[#EDE6F6] border-l-2 border-l-[#4B3862]' : 'hover:bg-[#FAF6FF]'
                  }`}
                >
                  <div className="min-w-0 pr-3">
                    <div className="text-xs font-semibold text-[#2A1F38] truncate">{ent.label}</div>
                    <div className="text-[11px] font-mono text-[#64748B] truncate">{ent.endpoint}</div>
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#334155] tabular-nums shrink-0">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 bg-[#FAF6FF]">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold text-[#047857]">GET</span>
                <span className="text-xs font-mono font-semibold text-[#2A1F38]">
                  {selectedDescriptor.endpoint}
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">{selectedDescriptor.description}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#2A1F38] bg-white border border-[#CBD5E1] rounded hover:bg-[#FAF6FF] whitespace-nowrap shrink-0"
              >
                {copiedKey === selectedEntity ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#047857]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy JSON
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleExportSelectedJson}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#2A1F38] bg-white border border-[#CBD5E1] rounded hover:bg-[#FAF6FF] whitespace-nowrap shrink-0"
              >
                <Code2 className="w-3.5 h-3.5" />
                .JSON
              </button>
              <button
                type="button"
                onClick={handleExportSelectedExcel}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#2A1F38] rounded hover:bg-[#3A2C4E] whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export .XLSX
              </button>
            </div>
          </div>
          <div className="p-4 bg-[#2A1F38] text-[#E2E8F0] font-mono text-xs overflow-auto max-h-[410px]">
            <pre className="whitespace-pre">{JSON.stringify(apiEnvelope, null, 2)}</pre>
          </div>
        </div>
      </div>

      {/* External API Connector Blueprints */}
      <div className="bg-white border border-[#E2E8F0] rounded">
        <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#2A1F38]">External Integration Contracts</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Standard ITAD ecosystem endpoints designed for automated ERP synchronization.
            </p>
          </div>
          <Webhook className="w-4 h-4 text-[#94A3B8]" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#FAF6FF] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 px-4">Connector</th>
                <th className="py-2.5 px-4">Protocol / Format</th>
                <th className="py-2.5 px-4">Flow</th>
                <th className="py-2.5 px-4">Mapped Data Payload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {CONNECTOR_SPECS.map((spec) => (
                <tr key={spec.name} className="hover:bg-[#FAF6FF]">
                  <td className="py-3 px-4 font-semibold text-[#2A1F38] whitespace-nowrap">{spec.name}</td>
                  <td className="py-3 px-4 font-mono text-[#334155] whitespace-nowrap">{spec.protocol}</td>
                  <td className="py-3 px-4 font-medium text-[#047857] whitespace-nowrap">{spec.direction}</td>
                  <td className="py-3 px-4 text-[#475569]">{spec.payload}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
