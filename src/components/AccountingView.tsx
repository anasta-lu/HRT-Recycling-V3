import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Plus, X, Filter, ShieldAlert, Lock } from 'lucide-react';
import {
  buildOracleAccountString,
  Client,
  CONTROLLED_MASTER_ITEMS,
  CONTROLLED_MATERIAL_GROUPS,
  deriveOracleCostCenterFromWarehouse,
  formatMoney,
  GL_DEPARTMENTS,
  GL_STREAMS,
  GlAccount,
  GlAccountType,
  JournalEntry,
  NormalBalance,
  ORACLE_HIERARCHY_TREES,
  Organization,
  TaxCode,
  validateOracleCvr,
  Warehouse,
} from '../types/erp';
import { createGlAccount, createJournalEntry } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';

interface Props {
  uid: string;
  organization: Organization;
  warehouses: Warehouse[];
  clients: Client[];
  glAccounts: GlAccount[];
  journalEntries: JournalEntry[];
  onRefresh: () => Promise<void>;
}

const ACCOUNT_TYPES: GlAccountType[] = [
  'Asset',
  'Liability',
  'Equity',
  'Revenue',
  'COGS',
  'Expense',
];
const TAX_CODES: TaxCode[] = ['GST 10%', 'GST Free', 'BAS Excluded', 'Input Taxed'];

const ORACLE_SEGMENTS_BLUEPRINT = [
  { seg: 'Seg 1', name: 'Entity (Primary Balancing)', digits: '3 Digits', example: '101 (Ezy Recycling)' },
  { seg: 'Seg 2', name: 'Cost Center / Plant (SLA)', digits: '4 Digits', example: '2100 (Wetherill Park NSW)' },
  { seg: 'Seg 3', name: 'Natural Account', digits: '5 Digits', example: '41100 (NTCRS Revenue)' },
  { seg: 'Seg 4', name: 'Revenue Stream / LOB', digits: '3 Digits', example: '101 (NTCRS / IPR)' },
  { seg: 'Seg 5', name: 'Intercompany', digits: '3 Digits', example: '000 / 102 (Refining)' },
  { seg: 'Seg 6', name: 'Future', digits: '3 Digits', example: '000 (Reserved)' },
];

export function AccountingView({
  uid,
  organization,
  warehouses,
  clients,
  glAccounts,
  journalEntries,
  onRefresh,
}: Props) {
  const [tab, setTab] = useState<'coa' | 'catalog' | 'journal' | 'pnl' | 'trial'>('coa');
  const [dimTree, setDimTree] = useState('ALL');
  const [dimWarehouse, setDimWarehouse] = useState('ALL');
  const [dimDepartment, setDimDepartment] = useState('ALL');
  const [dimStream, setDimStream] = useState('ALL');
  const [dimClient, setDimClient] = useState('ALL');
  const [catalogGroupFilter, setCatalogGroupFilter] = useState('ALL');

  const [showAccModal, setShowAccModal] = useState(false);
  const [showJeModal, setShowJeModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // New Account Form (5-digit Oracle Natural Account)
  const [accountCode, setAccountCode] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState<GlAccountType>('Expense');
  const [taxCode, setTaxCode] = useState<TaxCode>('GST 10%');
  const [accDesc, setAccDesc] = useState('');

  // New Dimensional Journal Entry Form
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('MANUAL');
  const [description, setDescription] = useState('');
  const [debitAccount, setDebitAccount] = useState('');
  const [creditAccount, setCreditAccount] = useState('');
  const [amount, setAmount] = useState(500);
  const [jeWarehouse, setJeWarehouse] = useState(warehouses[0]?.code || 'NSW-WP1');
  const [jeDepartment, setJeDepartment] = useState<string>(GL_DEPARTMENTS[0]);
  const [jeStream, setJeStream] = useState<string>(GL_STREAMS[0]);
  const [jeClientCode, setJeClientCode] = useState('UNASSIGNED');

  const accountLabels = useMemo(() => {
    const fromDb = glAccounts
      .filter((a) => a.active)
      .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
      .map((a) => `${a.accountCode} · ${a.accountName}`);
    if (fromDb.length > 0) return fromDb;
    return [
      '11100 · Cash & Operating Bank (AUD)',
      '12100 · Accounts Receivable Control',
      '21100 · Accounts Payable Control',
      '31100 · Issued Share Capital & Retained Earnings',
      '41100 · NTCRS & IPR Co-Regulatory Revenue',
      '41200 · E-Waste, Corporate & Solar Gate Fees',
      '41300 · Refined Commodities & Scrap Offtake',
      '41400 · ITAD Processing & Hardware Remarketing',
      '51100 · Direct Plant Labour, Casuals & Super',
      '51200 · Inbound, Outbound & Internal Freight COGS',
      '61100 · Corporate Salaries, Recruitment & HR',
    ];
  }, [glAccounts]);

  // Live Cross-Validation Rules (CVR-01 & CVR-02) check for Manual Journal Modal
  const cvrViolation = useMemo(() => {
    const debitErr = debitAccount
      ? validateOracleCvr(debitAccount, jeDepartment, jeStream)
      : null;
    if (debitErr) {
      // Allow mixed Balance Sheet + P&L entries (e.g. DR 12100 AR / CR 41100 Revenue) where BS leg auto-maps Seg 4 to 000
      const debitIsBs =
        debitAccount.startsWith('1') ||
        debitAccount.startsWith('2') ||
        debitAccount.startsWith('3');
      const creditIsBs =
        creditAccount.startsWith('1') ||
        creditAccount.startsWith('2') ||
        creditAccount.startsWith('3');
      if (debitIsBs && creditIsBs) {
        return debitErr;
      }
      if (!debitIsBs) {
        return debitErr;
      }
    }
    const creditErr = creditAccount
      ? validateOracleCvr(creditAccount, jeDepartment, jeStream)
      : null;
    if (creditErr) {
      const creditIsBs =
        creditAccount.startsWith('1') ||
        creditAccount.startsWith('2') ||
        creditAccount.startsWith('3');
      if (!creditIsBs) return creditErr;
    }
    return null;
  }, [debitAccount, creditAccount, jeDepartment, jeStream]);

  // Dimension + Oracle Account Hierarchy Tree filtered Journal Entries
  const filteredEntries = useMemo(() => {
    const activeTree = ORACLE_HIERARCHY_TREES.find((t) => t.id === dimTree);
    return journalEntries.filter((je) => {
      if (activeTree) {
        const matchesTree = activeTree.costCenterPrefixes.some((prefix) =>
          (je.dimDepartment || '').startsWith(prefix)
        );
        if (!matchesTree) return false;
      }
      if (dimWarehouse !== 'ALL' && je.dimWarehouse !== dimWarehouse) return false;
      if (dimDepartment !== 'ALL' && je.dimDepartment !== dimDepartment) return false;
      if (dimStream !== 'ALL' && je.dimStream !== dimStream) return false;
      if (dimClient !== 'ALL' && je.dimClientCode !== dimClient) return false;
      return true;
    });
  }, [journalEntries, dimTree, dimWarehouse, dimDepartment, dimStream, dimClient]);

  // Account Balances & Trial Balance computed from dimension-filtered entries
  const ledgerSummary = useMemo(() => {
    const accountTypeMap = new Map<string, GlAccountType>();
    glAccounts.forEach((a) => {
      accountTypeMap.set(`${a.accountCode} · ${a.accountName}`, a.accountType);
    });

    const inferType = (label: string): GlAccountType => {
      const explicit = accountTypeMap.get(label);
      if (explicit) return explicit;
      const code = label.trim().charAt(0);
      if (code === '1') return 'Asset';
      if (code === '2') return 'Liability';
      if (code === '3') return 'Equity';
      if (code === '4') return 'Revenue';
      if (code === '5') return 'COGS';
      return 'Expense';
    };

    const balances = new Map<string, { account: string; type: GlAccountType; debit: number; credit: number }>();
    const ensure = (label: string) => {
      if (!balances.has(label)) {
        balances.set(label, { account: label, type: inferType(label), debit: 0, credit: 0 });
      }
      return balances.get(label)!;
    };

    filteredEntries.forEach((je) => {
      ensure(je.debitAccount).debit += je.amount;
      ensure(je.creditAccount).credit += je.amount;
    });

    const rows = Array.from(balances.values()).sort((a, b) => a.account.localeCompare(b.account));
    const totalDebits = rows.reduce((s, r) => s + r.debit, 0);
    const totalCredits = rows.reduce((s, r) => s + r.credit, 0);

    const revenue = rows
      .filter((r) => r.type === 'Revenue')
      .reduce((s, r) => s + (r.credit - r.debit), 0);
    const cogs = rows
      .filter((r) => r.type === 'COGS')
      .reduce((s, r) => s + (r.debit - r.credit), 0);
    const expenses = rows
      .filter((r) => r.type === 'Expense')
      .reduce((s, r) => s + (r.debit - r.credit), 0);
    const grossProfit = revenue - cogs;
    const netIncome = grossProfit - expenses;

    const totalAssets = rows
      .filter((r) => r.type === 'Asset')
      .reduce((s, r) => s + (r.debit - r.credit), 0);
    const totalLiabilities = rows
      .filter((r) => r.type === 'Liability')
      .reduce((s, r) => s + (r.credit - r.debit), 0);
    const totalEquity = rows
      .filter((r) => r.type === 'Equity')
      .reduce((s, r) => s + (r.credit - r.debit), 0);

    return {
      rows,
      totalDebits,
      totalCredits,
      revenue,
      cogs,
      grossProfit,
      expenses,
      netIncome,
      totalAssets,
      totalLiabilities,
      totalEquity,
    };
  }, [filteredEntries, glAccounts]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const normalBalance: NormalBalance =
        accountType === 'Asset' || accountType === 'COGS' || accountType === 'Expense'
          ? 'Debit'
          : 'Credit';
      await createGlAccount(uid, {
        accountCode,
        accountName,
        accountType,
        normalBalance,
        taxCode,
        description: accDesc,
        active: true,
      });
      await onRefresh();
      setShowAccModal(false);
      setAccountCode('');
      setAccountName('');
      setAccDesc('');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateJe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!debitAccount || !creditAccount || debitAccount === creditAccount || cvrViolation) return;
    setSaving(true);
    try {
      await createJournalEntry(uid, {
        entryNumber: `JE-2026-${String(journalEntries.length + 1).padStart(4, '0')}`,
        entryDate,
        reference,
        description,
        debitAccount,
        creditAccount,
        amount,
        sourceModule: 'Manual',
        dimWarehouse: jeWarehouse,
        dimDepartment: jeDepartment,
        dimStream: jeStream,
        dimClientCode: jeClientCode,
      });
      await onRefresh();
      setShowJeModal(false);
      setDescription('');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (tab === 'coa') {
      exportToExcel(
        glAccounts.map((a) => ({
          'Seg 3 Natural Code': a.accountCode,
          'Account Name': a.accountName,
          Type: a.accountType,
          'Normal Balance': a.normalBalance,
          'AU Tax / GST Code': a.taxCode,
          'Oracle Blueprint Notes': a.description,
          Active: a.active ? 'Yes' : 'No',
        })),
        'Oracle_COA',
        `${organization.workspaceCode.toLowerCase()}-oracle-chart-of-accounts.xlsx`
      );
    } else if (tab === 'catalog') {
      exportToExcel(
        CONTROLLED_MASTER_ITEMS.map((item) => ({
          'SKU Code': item.skuCode,
          'Group Code': item.groupCode,
          'Material Group': item.groupName,
          'Standardized Item Name': item.itemName,
          UOM: item.uom,
          'Default Rate (AUD)': item.defaultRateAud,
          'Locked Oracle Natural Account': item.glNaturalAccount,
          'Locked Oracle Revenue Stream': item.glRevenueStream,
          'Default Sanitization': item.defaultWipeMethod,
          'Staff Entry Policy': 'Pre-Configured Locked',
        })),
        'Controlled_Item_Catalog',
        `${organization.workspaceCode.toLowerCase()}-controlled-item-catalog.xlsx`
      );
    } else if (tab === 'journal') {
      exportToExcel(
        filteredEntries.map((je) => ({
          'Entry #': je.entryNumber,
          Date: je.entryDate,
          Reference: je.reference,
          Description: je.description,
          'DR Oracle 6-Segment': buildOracleAccountString({
            entity: '101',
            costCenterLabel: je.dimDepartment,
            naturalAccountLabel: je.debitAccount,
            streamLabel: je.dimStream,
            clientOrIcCode: je.dimClientCode,
          }),
          'Debit Account': je.debitAccount,
          'CR Oracle 6-Segment': buildOracleAccountString({
            entity: '101',
            costCenterLabel: je.dimDepartment,
            naturalAccountLabel: je.creditAccount,
            streamLabel: je.dimStream,
            clientOrIcCode: je.dimClientCode,
          }),
          'Credit Account': je.creditAccount,
          Amount: je.amount,
          Source: je.sourceModule,
          Warehouse: je.dimWarehouse,
          'Cost Center': je.dimDepartment,
          'Revenue Stream': je.dimStream,
          'Client / IC': je.dimClientCode,
        })),
        'Oracle_GL_Journals',
        `${organization.workspaceCode.toLowerCase()}-oracle-gl-journals.xlsx`
      );
    } else {
      exportToExcel(
        ledgerSummary.rows.map((r) => ({
          Account: r.account,
          Type: r.type,
          Debits: r.debit,
          Credits: r.credit,
          'Net Balance':
            r.type === 'Asset' || r.type === 'COGS' || r.type === 'Expense'
              ? r.debit - r.credit
              : r.credit - r.debit,
          'Oracle Tree Filter': dimTree,
          'Warehouse Filter': dimWarehouse,
          'Cost Center Filter': dimDepartment,
          'Stream Filter': dimStream,
        })),
        'Dimensional_GL_Report',
        `${organization.workspaceCode.toLowerCase()}-dimensional-financials.xlsx`
      );
    }
  };

  const warehouseOptions = useMemo(() => {
    const set = new Set<string>(['CORP', ...warehouses.map((w) => w.code)]);
    journalEntries.forEach((j) => j.dimWarehouse && set.add(j.dimWarehouse));
    return Array.from(set);
  }, [warehouses, journalEntries]);

  const clientCodeOptions = useMemo(() => {
    const set = new Set<string>(['UNASSIGNED', 'IC-102', ...clients.map((c) => c.accountCode)]);
    journalEntries.forEach((j) => j.dimClientCode && set.add(j.dimClientCode));
    return Array.from(set);
  }, [clients, journalEntries]);

  const filteredMasterItems = useMemo(() => {
    if (catalogGroupFilter === 'ALL') return CONTROLLED_MASTER_ITEMS;
    return CONTROLLED_MASTER_ITEMS.filter((i) => i.groupCode === catalogGroupFilter);
  }, [catalogGroupFilter]);

  return (
    <div className="space-y-5">
      {/* Multi-Dimensional & Oracle Hierarchy Tree Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
            <Filter className="w-3.5 h-3.5 text-[#4B3862]" />
            Oracle Dimensions:
          </div>
          <select
            value={dimTree}
            onChange={(e) => setDimTree(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
          >
            <option value="ALL">All Hierarchy Trees</option>
            {ORACLE_HIERARCHY_TREES.map((tree) => (
              <option key={tree.id} value={tree.id}>
                {tree.label}
              </option>
            ))}
          </select>
          <select
            value={dimWarehouse}
            onChange={(e) => setDimWarehouse(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="ALL">All Warehouses</option>
            {warehouseOptions.map((w) => (
              <option key={w} value={w}>
                Site: {w}
              </option>
            ))}
          </select>
          <select
            value={dimDepartment}
            onChange={(e) => setDimDepartment(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="ALL">All Cost Centers (Seg 2)</option>
            {GL_DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                CC: {d}
              </option>
            ))}
          </select>
          <select
            value={dimStream}
            onChange={(e) => setDimStream(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="ALL">All Revenue Streams (Seg 4)</option>
            {GL_STREAMS.map((s) => (
              <option key={s} value={s}>
                Stream: {s}
              </option>
            ))}
          </select>
          <select
            value={dimClient}
            onChange={(e) => setDimClient(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="ALL">All Clients / IC</option>
            {clientCodeOptions.map((c) => (
              <option key={c} value={c}>
                Partner: {c}
              </option>
            ))}
          </select>
        </div>

        {(dimTree !== 'ALL' ||
          dimWarehouse !== 'ALL' ||
          dimDepartment !== 'ALL' ||
          dimStream !== 'ALL' ||
          dimClient !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setDimTree('ALL');
              setDimWarehouse('ALL');
              setDimDepartment('ALL');
              setDimStream('ALL');
              setDimClient('ALL');
            }}
            className="text-xs font-semibold text-[#4B3862] hover:underline cursor-pointer"
          >
            Clear Dimensions
          </button>
        )}
      </div>

      {/* Tabs + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
          {[
            { id: 'coa', label: `Oracle 6-Seg COA (${glAccounts.length})` },
            { id: 'catalog', label: `Controlled Item Catalog (${CONTROLLED_MASTER_ITEMS.length})` },
            { id: 'journal', label: `Journal Ledger (${filteredEntries.length})` },
            { id: 'pnl', label: 'Dimensional P&L' },
            { id: 'trial', label: 'Trial Balance & BS' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'coa' | 'catalog' | 'journal' | 'pnl' | 'trial')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => setShowAccModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Natural Account
          </button>
          <button
            type="button"
            onClick={() => {
              setDebitAccount(accountLabels[1] || accountLabels[0] || '');
              setCreditAccount(accountLabels[4] || accountLabels[0] || '');
              const firstWh = warehouses[0]?.code || 'NSW-WP1';
              setJeWarehouse(firstWh);
              setJeDepartment(deriveOracleCostCenterFromWarehouse(firstWh));
              setJeStream(GL_STREAMS[0]);
              setShowJeModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Post Journal Entry
          </button>
        </div>
      </div>

      {/* Tab 1: Oracle Fusion 6-Segment Chart of Accounts */}
      {tab === 'coa' && (
        <div className="space-y-4">
          {/* Oracle 6-Segment Architecture Blueprint Strip */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Oracle Fusion 6-Segment Chart of Accounts Blueprint
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Replaces legacy flat Xero accounts with a governed 6-segment structure, Warehouse→Cost Center SLA mapping, and active CVR-01/CVR-02 controls.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-3 py-1.5 rounded border border-slate-200">
                101.2100.41100.101.000.000
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {ORACLE_SEGMENTS_BLUEPRINT.map((s) => (
                <div
                  key={s.seg}
                  className="p-2.5 rounded border border-slate-200 bg-slate-50/70 text-[11px]"
                >
                  <div className="flex items-center justify-between font-mono font-bold text-slate-900">
                    <span>{s.seg}</span>
                    <span className="text-[#4B3862]">{s.digits}</span>
                  </div>
                  <div className="font-semibold text-slate-800 mt-1 leading-tight">{s.name}</div>
                  <div className="text-slate-500 font-mono text-[10px] mt-1 truncate">
                    {s.example}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {glAccounts.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                No GL accounts configured yet. Load the Randomized Ezy Recycling + Oracle Fusion Demo in Organization Settings to populate the 22 clean 5-digit Oracle Natural Accounts.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-5">Seg 3 Code</th>
                      <th className="py-2.5 px-4">Natural Account Name</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Normal Balance</th>
                      <th className="py-2.5 px-4">AU Tax / GST Code</th>
                      <th className="py-2.5 px-5">Oracle Governance / CVR Rule</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {[...glAccounts]
                      .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
                      .map((acc) => (
                        <tr key={acc.id} className="hover:bg-slate-50">
                          <td className="py-3 px-5 font-mono font-bold text-slate-900">
                            {acc.accountCode}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            {acc.accountName}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{acc.accountType}</td>
                          <td className="py-3 px-4 font-mono text-slate-600">{acc.normalBalance}</td>
                          <td className="py-3 px-4 font-mono text-slate-700">{acc.taxCode}</td>
                          <td className="py-3 px-5 text-slate-500 max-w-md truncate">
                            {acc.description || '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Controlled Material Groups & Pre-Configured Master Item Catalog */}
      {tab === 'catalog' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4B3862]">
                <Lock className="w-3.5 h-3.5" />
                Strict Master Item &amp; COA Control (Zero Ad-Hoc Material Entry)
              </div>
              <p className="text-xs text-slate-600 mt-1 max-w-3xl">
                Every material processed across Receiving, Inventory, and Settlements must map to one of these 6 controlled Material Groups and 14 pre-configured SKUs. Warehouse staff cannot create unconfigured materials or override Oracle COA account assignments.
              </p>
            </div>
            <select
              value={catalogGroupFilter}
              onChange={(e) => setCatalogGroupFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md shrink-0"
            >
              <option value="ALL">All 6 Material Groups ({CONTROLLED_MASTER_ITEMS.length} SKUs)</option>
              {CONTROLLED_MATERIAL_GROUPS.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.code} · {g.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">SKU Code</th>
                    <th className="py-2.5 px-4">Controlled Material Group</th>
                    <th className="py-2.5 px-4">Pre-Configured Item Name</th>
                    <th className="py-2.5 px-4">UOM / Ref Rate</th>
                    <th className="py-2.5 px-4">Locked Oracle Natural Account</th>
                    <th className="py-2.5 px-5">Locked Seg 4 Stream</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredMasterItems.map((item) => (
                    <tr key={item.skuCode} className="hover:bg-slate-50">
                      <td className="py-3 px-5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {item.skuCode}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{item.groupCode}</div>
                        <div className="text-[11px] text-slate-500">{item.groupName}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {item.itemName}
                        <div className="text-[11px] text-slate-500">
                          Default: {item.defaultWipeMethod}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatMoney(item.defaultRateAud, organization.currency)} / {item.uom}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-800">
                        {item.glNaturalAccount}
                      </td>
                      <td className="py-3 px-5 font-mono text-[11px] text-slate-600">
                        {item.glRevenueStream}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Dimensional Journal Entries with Computed Oracle 6-Segment Code */}
      {tab === 'journal' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredEntries.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No journal entries match the selected Oracle dimensions or Hierarchy Tree.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">Entry # / Date</th>
                    <th className="py-2.5 px-4">Description &amp; Ref</th>
                    <th className="py-2.5 px-4">Oracle 6-Segment Strings &amp; Accounts</th>
                    <th className="py-2.5 px-4">Site · Cost Center · Stream · Partner</th>
                    <th className="py-2.5 px-5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredEntries.map((je) => {
                    const drOracle = buildOracleAccountString({
                      entity: '101',
                      costCenterLabel: je.dimDepartment,
                      naturalAccountLabel: je.debitAccount,
                      streamLabel: je.dimStream,
                      clientOrIcCode: je.dimClientCode,
                    });
                    const crOracle = buildOracleAccountString({
                      entity: '101',
                      costCenterLabel: je.dimDepartment,
                      naturalAccountLabel: je.creditAccount,
                      streamLabel: je.dimStream,
                      clientOrIcCode: je.dimClientCode,
                    });
                    return (
                      <tr key={je.id} className="hover:bg-slate-50">
                        <td className="py-3 px-5 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">{je.entryNumber}</div>
                          <div className="font-mono text-[11px] text-slate-500">{je.entryDate}</div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-medium text-slate-900">{je.description}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {je.sourceModule} · Ref {je.reference || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-900">
                            <span className="font-mono text-[11px] font-bold text-[#2A1F38] mr-1.5">
                              {drOracle}
                            </span>
                            DR {je.debitAccount}
                          </div>
                          <div className="text-slate-500 pl-3 mt-0.5">
                            <span className="font-mono text-[11px] text-slate-600 mr-1.5">
                              {crOracle}
                            </span>
                            CR {je.creditAccount}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[11px] text-slate-600">
                          <span className="font-mono font-semibold text-slate-800">{je.dimWarehouse}</span>
                          {' · '}
                          {je.dimDepartment}
                          {' · '}
                          {je.dimStream}
                          {' · '}
                          <span className="font-mono">{je.dimClientCode}</span>
                        </td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(je.amount, organization.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Dimensional Profit & Loss Statement */}
      {tab === 'pnl' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-3xl space-y-5">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Dimensional Profit &amp; Loss Statement (Oracle 6-Segment Rollup)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tree: {dimTree} · Site: {dimWarehouse} · CC: {dimDepartment} · Stream: {dimStream} · Partner: {dimClient}
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500">{organization.currency}</span>
          </div>

          <table className="w-full text-xs border-collapse">
            <tbody className="divide-y divide-slate-200">
              {ledgerSummary.rows
                .filter((r) => r.type === 'Revenue')
                .map((r) => (
                  <tr key={r.account}>
                    <td className="py-2.5 text-slate-800">{r.account}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-900">
                      {formatMoney(r.credit - r.debit, organization.currency)}
                    </td>
                  </tr>
                ))}
              <tr className="bg-slate-50 font-semibold">
                <td className="py-2.5 px-2 text-slate-900">Total Trading Income</td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900">
                  {formatMoney(ledgerSummary.revenue, organization.currency)}
                </td>
              </tr>

              {ledgerSummary.rows
                .filter((r) => r.type === 'COGS')
                .map((r) => (
                  <tr key={r.account}>
                    <td className="py-2.5 text-slate-700">Less: {r.account}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-700">
                      −{formatMoney(r.debit - r.credit, organization.currency)}
                    </td>
                  </tr>
                ))}
              <tr className="bg-slate-50 font-semibold">
                <td className="py-2.5 px-2 text-slate-900">Gross Profit</td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900">
                  {formatMoney(ledgerSummary.grossProfit, organization.currency)}
                </td>
              </tr>

              {ledgerSummary.rows
                .filter((r) => r.type === 'Expense')
                .map((r) => (
                  <tr key={r.account}>
                    <td className="py-2.5 text-slate-700">Less: {r.account}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-700">
                      −{formatMoney(r.debit - r.credit, organization.currency)}
                    </td>
                  </tr>
                ))}
              <tr className="bg-slate-900 text-white font-bold text-sm">
                <td className="py-3 px-3">Net Operating Profit / (Loss)</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  {formatMoney(ledgerSummary.netIncome, organization.currency)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 5: Trial Balance & Balance Sheet */}
      {tab === 'trial' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">Trial Balance</h3>
              <span className="text-xs font-semibold text-emerald-700">
                Balanced (DR = CR)
              </span>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Natural Account</th>
                  <th className="py-2.5 px-4 text-right">Debits</th>
                  <th className="py-2.5 px-5 text-right">Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {ledgerSummary.rows.map((r) => (
                  <tr key={r.account}>
                    <td className="py-2.5 px-5 text-slate-800">{r.account}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {r.debit > 0 ? formatMoney(r.debit, organization.currency) : '—'}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-900">
                      {r.credit > 0 ? formatMoney(r.credit, organization.currency) : '—'}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td className="py-3 px-5 text-slate-900">Totals</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(ledgerSummary.totalDebits, organization.currency)}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(ledgerSummary.totalCredits, organization.currency)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">
              Balance Sheet Summary (Entity 101)
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-800">Total Assets</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {formatMoney(ledgerSummary.totalAssets, organization.currency)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <span className="text-slate-600">Total Liabilities</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatMoney(ledgerSummary.totalLiabilities, organization.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Owner Equity</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatMoney(ledgerSummary.totalEquity, organization.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Current Period Net Earnings</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    ledgerSummary.netIncome >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatMoney(ledgerSummary.netIncome, organization.currency)}
                </span>
              </div>
              <div className="flex justify-between pt-3 border-t border-slate-200 font-bold text-slate-900">
                <span>Total Liabilities &amp; Equity</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(
                    ledgerSummary.totalLiabilities +
                      ledgerSummary.totalEquity +
                      ledgerSummary.netIncome,
                    organization.currency
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add 5-Digit Oracle Natural Account Modal */}
      {showAccModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Add Oracle Segment 3 Natural Account
              </h3>
              <button
                type="button"
                onClick={() => setShowAccModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    5-Digit Code *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={5}
                    value={accountCode}
                    onChange={(e) =>
                      setAccountCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))
                    }
                    placeholder="41600"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="Solar PV Recovery Revenue"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Type
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as GlAccountType)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    AU Tax / GST Code
                  </label>
                  <select
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value as TaxCode)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {TAX_CODES.map((tc) => (
                      <option key={tc} value={tc}>
                        {tc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Oracle Mapping / CVR Notes
                </label>
                <input
                  type="text"
                  value={accDesc}
                  onChange={(e) => setAccDesc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAccModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md cursor-pointer"
                >
                  {saving ? 'Adding...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Post Dimensional Journal Entry Modal with Live CVR-01 & CVR-02 Enforcement */}
      {showJeModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Post Oracle 6-Segment Journal Entry
              </h3>
              <button
                type="button"
                onClick={() => setShowJeModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateJe} className="p-6 space-y-4">
              {cvrViolation && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <div>
                    <div className="font-bold">Oracle Cross-Validation Rule Blocked</div>
                    <div className="mt-0.5">{cvrViolation}</div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Reference</label>
                  <input
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount ({organization.currency}) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Monthly plant granulator accrual or intercompany copper transfer..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Debit Natural Account *
                  </label>
                  <select
                    required
                    value={debitAccount}
                    onChange={(e) => setDebitAccount(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {accountLabels.map((lbl) => (
                      <option key={lbl} value={lbl}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Credit Natural Account *
                  </label>
                  <select
                    required
                    value={creditAccount}
                    onChange={(e) => setCreditAccount(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {accountLabels.map((lbl) => (
                      <option key={lbl} value={lbl}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Oracle Segments 2, 4, 5 */}
              <div className="pt-3 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-500 mb-2">
                  Oracle Segments (Site → Cost Center SLA, Revenue Stream, Partner / IC)
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Warehouse Site (Auto-derives Seg 2)
                    </label>
                    <select
                      value={jeWarehouse}
                      onChange={(e) => {
                        setJeWarehouse(e.target.value);
                        setJeDepartment(deriveOracleCostCenterFromWarehouse(e.target.value));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {warehouseOptions.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Seg 2 · Cost Center
                    </label>
                    <select
                      value={jeDepartment}
                      onChange={(e) => setJeDepartment(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {GL_DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Seg 4 · Revenue Stream
                    </label>
                    <select
                      value={jeStream}
                      onChange={(e) => setJeStream(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {GL_STREAMS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Seg 5 · Client / Intercompany (IC-102)
                    </label>
                    <select
                      value={jeClientCode}
                      onChange={(e) => setJeClientCode(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {clientCodeOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowJeModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || debitAccount === creditAccount || Boolean(cvrViolation)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Posting...' : 'Post Balanced Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
