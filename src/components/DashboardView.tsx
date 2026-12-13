import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, AlertCircle, Plus, Database, BookOpen, FileSpreadsheet } from 'lucide-react';
import {
  ApBill,
  ArInvoice,
  Asset,
  Client,
  ErpModule,
  formatMoney,
  formatWeight,
  Order,
  ORDER_STAGES,
  Organization,
  SalesOrder,
  Settlement,
  Warehouse,
} from '../types/erp';
import { ErpFlowArtwork } from './RadicalTgArtwork';

interface Props {
  organization: Organization;
  warehouses?: Warehouse[];
  clients: Client[];
  orders: Order[];
  assets: Asset[];
  salesOrders: SalesOrder[];
  settlements: Settlement[];
  arInvoices?: ArInvoice[];
  apBills?: ApBill[];
  onNavigate: (module: ErpModule) => void;
  onQuickSeed: () => Promise<void>;
  seeding: boolean;
}

export function DashboardView({
  organization,
  warehouses = [],
  clients,
  orders,
  assets,
  salesOrders,
  settlements,
  arInvoices = [],
  apBills = [],
  onNavigate,
  onQuickSeed,
  seeding,
}: Props) {
  const metrics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.stage !== 'Settled').length;
    const totalWeightLbs = assets.reduce((sum, a) => sum + (a.weightLbs || 0), 0);
    const totalRecoveryValue = assets.reduce(
      (sum, a) => sum + (a.soldPrice > 0 ? a.soldPrice : a.estimatedValue || 0),
      0
    );
    const realizedSales = salesOrders.reduce((sum, s) => sum + (s.salePrice || 0), 0);
    const wipeRequired = assets.filter((a) => a.wipeStatus !== 'Not Required');
    const wipePassed = wipeRequired.filter((a) => a.wipeStatus === 'Passed').length;
    const wipePassRate =
      wipeRequired.length > 0 ? Math.round((wipePassed / wipeRequired.length) * 100) : 100;
    const pendingSettlementsTotal = settlements
      .filter((s) => s.status !== 'Paid')
      .reduce((sum, s) => sum + (s.netClientPayout || 0), 0);

    return {
      activeOrders,
      totalAssets: assets.length,
      totalWeightLbs,
      totalRecoveryValue,
      realizedSales,
      wipePassRate,
      wipeRequiredCount: wipeRequired.length,
      pendingSettlementsTotal,
    };
  }, [orders, assets, salesOrders, settlements]);

  const stageCounts = useMemo(() => {
    return ORDER_STAGES.map((stage) => ({
      stage,
      count: orders.filter((o) => o.stage === stage).length,
    }));
  }, [orders]);

  const categoryChartData = useMemo(() => {
    const map = new Map<string, { category: string; value: number; units: number }>();
    assets.forEach((a) => {
      const existing = map.get(a.category) || { category: a.category, value: 0, units: 0 };
      existing.units += 1;
      existing.value += a.soldPrice > 0 ? a.soldPrice : a.estimatedValue || 0;
      map.set(a.category, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [assets]);

  const exceptions = useMemo(() => {
    const list: {
      id: string;
      severity: 'critical' | 'warning';
      title: string;
      detail: string;
      actionLabel: string;
      target: ErpModule;
    }[] = [];

    assets
      .filter((a) => a.wipeStatus === 'Failed')
      .forEach((a) => {
        list.push({
          id: `wipe-${a.id}`,
          severity: 'critical',
          title: `Failed Data Erasure · ${a.assetTag}`,
          detail: `${a.manufacturer} ${a.model} (S/N ${a.serialNumber}) failed ${a.wipeMethod}. Quarantine or shred required.`,
          actionLabel: 'Open Sanitization',
          target: 'sanitization',
        });
      });

    orders
      .filter((o) => o.stage !== 'Scheduled' && o.receivedUnitCount < o.expectedUnitCount)
      .forEach((o) => {
        list.push({
          id: `recon-${o.id}`,
          severity: 'warning',
          title: `Receiving Variance · ${o.orderNumber}`,
          detail: `${o.clientName} — Received ${o.receivedUnitCount} of ${o.expectedUnitCount} expected units.`,
          actionLabel: 'Open Receiving',
          target: 'receiving',
        });
      });

    settlements
      .filter((s) => s.status === 'Pending Review')
      .forEach((s) => {
        list.push({
          id: `stl-${s.id}`,
          severity: 'warning',
          title: `Settlement Pending Client Approval · ${s.settlementNumber}`,
          detail: `${s.clientName} (${s.orderNumber}) — Net payout ${formatMoney(
            s.netClientPayout,
            organization.currency
          )}.`,
          actionLabel: 'Review Settlement',
          target: 'settlements',
        });
      });

    return list;
  }, [assets, orders, settlements, organization.currency]);

  const isBlankWorkspace = clients.length === 0 && orders.length === 0 && assets.length === 0;

  return (
    <div className="space-y-6">
      {/* Workspace Empty Onboarding Prompt */}
      {isBlankWorkspace && (
        <div className="bg-white border border-[#E4DEE8] rounded-lg p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8">
            <p className="text-xs font-semibold text-[#4B3862] mb-1">
              Workspace Ready · {organization.workspaceCode}
            </p>
            <h2 className="font-display text-lg font-bold text-[#2A1F38] tracking-tight">
              {organization.companyName} is initialized and ready for operations
            </h2>
            <p className="text-sm text-[#5B5367] mt-1 max-w-2xl">
              Begin by adding your first enterprise client account, or load the Ezy Recycling Australian Multi-Warehouse Demo (NSW-WP1, VIC-TRG, QLD-BRN, NSW-RTH, Oracle 6-Segment COA, Controlled Master Items, and External ERP AR/AP Handoff) for customer demos and training.
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-4">
              <button
                type="button"
                onClick={() => onNavigate('clients')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Client
              </button>
              {!organization.sampleSeeded && (
                <button
                  type="button"
                  onClick={onQuickSeed}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#2A1F38] bg-[#FAF6FF] border border-[#CFC6D9] rounded-md hover:bg-[#E7DDF0]/60 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Database className="w-3.5 h-3.5 text-[#4B3862]" />
                  {seeding ? 'Loading AU Demo...' : 'Load Australia Multi-Warehouse Demo'}
                </button>
              )}
            </div>
          </div>
          <div className="lg:col-span-4 max-w-[260px]">
            <ErpFlowArtwork />
          </div>
        </div>
      )}

      {/* Multi-Warehouse & Enterprise Finance Quick Strip — Radical TG Spectrum Accents */}
      {!isBlankWorkspace && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('warehouses')}
            className="text-left bg-white border border-[#E4DEE8] border-t-4 border-t-[#5AAEE6] rounded-lg p-4 hover:border-[#B7A3DA] transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B5367]">
              Active Facilities
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-[#2A1F38] tabular-nums">
              {warehouses.length} Warehouses
            </div>
            <div className="text-xs text-[#5B5367] truncate mt-0.5">
              {warehouses.map((w) => w.code).join(' · ') || organization.facilityName}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ar')}
            className="text-left bg-white border border-[#E4DEE8] border-t-4 border-t-[#F2994A] rounded-lg p-4 hover:border-[#B7A3DA] transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B5367]">
              AR Queued for ERP Sync
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-[#2A1F38] tabular-nums">
              {formatMoney(
                arInvoices.reduce((sum, inv) => sum + Math.max(0, inv.totalAmount - inv.amountPaid), 0),
                organization.currency
              )}
            </div>
            <div className="text-xs text-[#5B5367] mt-0.5">
              {arInvoices.length} billing drafts · Oracle / NetSuite / Xero / MYOB
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ap')}
            className="text-left bg-white border border-[#E4DEE8] border-t-4 border-t-[#EE7DB3] rounded-lg p-4 hover:border-[#B7A3DA] transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B5367]">
              AP Accruals for ERP Sync
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-[#2A1F38] tabular-nums">
              {formatMoney(
                apBills.reduce((sum, b) => sum + Math.max(0, b.totalAmount - b.amountPaid), 0),
                organization.currency
              )}
            </div>
            <div className="text-xs text-[#5B5367] mt-0.5">
              {apBills.length} cost accruals · Oracle / NetSuite / Xero / MYOB
            </div>
          </button>

          <div className="bg-white border border-[#E4DEE8] border-t-4 border-t-[#8DC63F] rounded-lg p-4 flex flex-col justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B5367]">
              Enablement &amp; Exports
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('training')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#2A1F38] bg-[#FAF6FF] border border-[#CFC6D9] rounded hover:border-[#4B3862] cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#4B3862]" />
                SOP &amp; Demo Script
              </button>
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#2A1F38] bg-[#FAF6FF] border border-[#CFC6D9] rounded hover:border-[#4B3862] cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#36B9AC]" />
                Excel &amp; API Hub
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Left-to-Right End-to-End Operational Flow Bar */}
      {!isBlankWorkspace && (
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold text-[#2A1F38]">
              End-to-End Operational Information Flow (Left to Right)
            </span>
            <span className="text-[11px] text-slate-500">
              Click any stage to open workbench
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {(
              [
                {
                  step: '01. Contracts & SLAs',
                  sub: 'Rate Cards & Clocks',
                  target: 'clients' as ErpModule,
                },
                {
                  step: '02. SO → IN / OUT',
                  sub: 'Orders & SLA Timers',
                  target: 'orders' as ErpModule,
                },
                {
                  step: '03. Dock Tare Intake',
                  sub: 'Gross/Tare/Net & Ex.',
                  target: 'receiving' as ErpModule,
                },
                {
                  step: '04. Mass-Balance',
                  sub: 'Yield & Downstream',
                  target: 'inventory' as ErpModule,
                },
                {
                  step: '05. 6-Step Settlement',
                  sub: '3-Way Tie-Out & Deval',
                  target: 'settlements' as ErpModule,
                },
                {
                  step: '06. AR / RCTI & Portal',
                  sub: 'Remittance & Audit',
                  target: 'ar' as ErpModule,
                },
              ] as const
            ).map((node, idx, arr) => (
              <button
                key={node.step}
                type="button"
                onClick={() => onNavigate(node.target)}
                className="group relative text-left px-3 py-2.5 bg-[#FAF6FF] border border-[#E4DEE8] rounded-md hover:border-[#4B3862] hover:bg-white transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-[#2A1F38] truncate">
                    {node.step}
                  </span>
                  {idx < arr.length - 1 && (
                    <ArrowRight className="w-3 h-3 text-[#B7A3DA] group-hover:text-[#4B3862] shrink-0" />
                  )}
                </div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5">{node.sub}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip — Flat Single Elevation with Hairline Dividers */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Active ITAD Orders</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {metrics.activeOrders}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {orders.length} total jobs · {clients.length} accounts
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Serialized Assets</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {metrics.totalAssets}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {formatWeight(metrics.totalWeightLbs, organization.weightUnit)} diverted
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Recovery Valuation</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {formatMoney(metrics.totalRecoveryValue, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {formatMoney(metrics.realizedSales, organization.currency)} realized sales
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Sanitization Pass Rate</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {metrics.wipePassRate}%
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {metrics.wipeRequiredCount} media-bearing units
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Open Settlements</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {formatMoney(metrics.pendingSettlementsTotal, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {settlements.filter((s) => s.status !== 'Paid').length} statements pending
          </p>
        </div>
      </div>

      {/* Job Pipeline Stage Funnel */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              ITAD Order Processing Pipeline
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Live job volume across pickup, dock receiving, audit, sanitization, remarketing, and settlement.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4B3862] hover:text-[#3A2A4F] cursor-pointer whitespace-nowrap shrink-0"
          >
            Manage Orders
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {stageCounts.map((item, idx) => (
            <button
              key={item.stage}
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-left p-3.5 rounded-md border border-slate-200 hover:border-slate-300 bg-slate-50/50 transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-medium text-slate-500 truncate">
                0{idx + 1}. {item.stage}
              </div>
              <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1">
                {item.count}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Recovery Chart + Operational Exceptions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Category Recovery Value Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Asset Valuation by Equipment Category
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Combined estimated and realized resale value ({organization.currency})
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
            >
              View Inventory
            </button>
          </div>

          {categoryChartData.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-md text-center p-6">
              <p className="text-sm font-medium text-slate-700">No serialized assets logged yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Scan assets through the Receiving &amp; Audit Workbench to generate category valuation analytics.
              </p>
            </div>
          ) : (
            <div className="w-full h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}`}
                  />
                  <Tooltip
                    formatter={(val) => [
                      formatMoney(Number(val ?? 0), organization.currency),
                      'Valuation',
                    ]}
                    contentStyle={{
                      backgroundColor: '#2A1F38',
                      border: 'none',
                      borderRadius: '6px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="value" fill="#4B3862" radius={[3, 3, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Operational Exceptions Queue */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Operational Exceptions Queue
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Failed wipes, receiving count variances, and pending settlement approvals
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-slate-600">
              {exceptions.length} open
            </span>
          </div>

          {exceptions.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-md text-center p-6">
              <p className="text-sm font-medium text-slate-700">No active exceptions</p>
              <p className="text-xs text-slate-500 mt-1">
                All received lots, erasure logs, and client settlements are reconciled.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {exceptions.slice(0, 6).map((ex) => (
                <div key={ex.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <AlertCircle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          ex.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                      <span
                        className={`text-xs font-semibold truncate ${
                          ex.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {ex.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{ex.detail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(ex.target)}
                    className="text-xs font-semibold text-slate-900 hover:text-[#4B3862] whitespace-nowrap shrink-0 cursor-pointer mt-0.5"
                  >
                    {ex.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders Ledger */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Recent ITAD Orders &amp; Lots
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
          >
            View All Orders
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No orders created yet. Schedule a pickup order in the Orders &amp; Logistics module.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-6">Order #</th>
                  <th className="py-2.5 px-4">Client Account</th>
                  <th className="py-2.5 px-4">Service Type</th>
                  <th className="py-2.5 px-4">Stage</th>
                  <th className="py-2.5 px-4 text-right">Received / Exp</th>
                  <th className="py-2.5 px-6 text-right">Weight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {orders.slice(0, 6).map((ord) => (
                  <tr
                    key={ord.id}
                    onClick={() => onNavigate('orders')}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-6 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {ord.orderNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">{ord.clientName}</td>
                    <td className="py-3 px-4 text-slate-600">{ord.serviceType}</td>
                    <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                      {ord.stage}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {ord.receivedUnitCount} / {ord.expectedUnitCount}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatWeight(ord.totalWeightLbs, organization.weightUnit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
