import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  X,
  ChevronRight,
  FileSpreadsheet,
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
  Link2,
} from 'lucide-react';
import {
  Asset,
  Client,
  extractParentSoNumber,
  formatMoney,
  formatWeight,
  getOrderDirection,
  Order,
  ORDER_STAGES,
  OrderDirection,
  OrderStage,
  Organization,
  ServiceType,
  Warehouse,
} from '../types/erp';
import { createOrder, updateOrder } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';
import { computeOrderSlaStatus, getClientContractProfile } from '../lib/workflowConfig';

interface Props {
  uid: string;
  organization: Organization;
  warehouses?: Warehouse[];
  clients: Client[];
  orders: Order[];
  assets: Asset[];
  onRefresh: () => Promise<void>;
  onGoToClients: () => void;
  onGoToReceiving: (orderId: string) => void;
}

const SERVICE_TYPES: ServiceType[] = [
  'ITAD Revenue Share',
  'Fee-for-Service Recycling',
  'Data Center Decommission',
  'Lease Return',
];

export function OrdersView({
  uid,
  organization,
  warehouses = [],
  clients,
  orders,
  assets,
  onRefresh,
  onGoToClients,
  onGoToReceiving,
}: Props) {
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | OrderDirection>('ALL');
  const [stageFilter, setStageFilter] = useState<'ALL' | OrderStage>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const soPrefix = (organization.orderPrefix || 'SO').toUpperCase().startsWith('SO')
    ? organization.orderPrefix.toUpperCase()
    : 'SO';

  const salesOrdersList = useMemo(
    () => orders.filter((o) => getOrderDirection(o.orderNumber) === 'Sales Order'),
    [orders]
  );

  const spawnedBySo = useMemo(() => {
    const map: Record<string, Order[]> = {};
    orders.forEach((o) => {
      const parent = extractParentSoNumber(o.slaNotes);
      if (parent) {
        if (!map[parent]) map[parent] = [];
        map[parent].push(o);
      }
    });
    return map;
  }, [orders]);

  // Create form state — defaults to Sales Order (SO-) first
  const [orderDirection, setOrderDirection] = useState<OrderDirection>('Sales Order');
  const [parentSoNumber, setParentSoNumber] = useState('');
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [orderNumber, setOrderNumber] = useState(`${soPrefix}-${17860 + orders.length}`);
  const [serviceType, setServiceType] = useState<ServiceType>('ITAD Revenue Share');
  const [scheduledPickupDate, setScheduledPickupDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [facilityLocation, setFacilityLocation] = useState(organization.facilityName);
  const [expectedUnitCount, setExpectedUnitCount] = useState(25);
  const [revenueSharePct, setRevenueSharePct] = useState(organization.defaultRevSharePct);
  const [logisticsFee, setLogisticsFee] = useState(organization.defaultLogisticsFee);
  const [processingFee, setProcessingFee] = useState(organization.defaultProcessingFee * 10);
  const [slaNotes, setSlaNotes] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (directionFilter !== 'ALL' && getOrderDirection(o.orderNumber) !== directionFilter) {
        return false;
      }
      if (stageFilter !== 'ALL' && o.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.clientName.toLowerCase().includes(q) ||
        o.serviceType.toLowerCase().includes(q) ||
        o.facilityLocation.toLowerCase().includes(q) ||
        o.slaNotes.toLowerCase().includes(q)
      );
    });
  }, [orders, search, directionFilter, stageFilter]);

  const nextOrderNumberFor = (dir: OrderDirection): string => {
    if (dir === 'Sales Order') return `${soPrefix}-${17860 + orders.length}`;
    if (dir === 'Outbound') return `OUT-${15320 + orders.length}`;
    return `IN-${27440 + orders.length}`;
  };

  const openCreateModal = (initialDir: OrderDirection = 'Sales Order', fromSo?: Order) => {
    const defaultClient = fromSo
      ? clients.find((c) => c.id === fromSo.clientId) || clients[0]
      : clients[0];

    const clientContract = defaultClient ? getClientContractProfile(uid, defaultClient) : null;

    setOrderDirection(initialDir);
    setParentSoNumber(fromSo ? fromSo.orderNumber : '');
    setClientId(fromSo ? fromSo.clientId : defaultClient?.id || '');
    setOrderNumber(nextOrderNumberFor(initialDir));
    setServiceType(
      fromSo
        ? fromSo.serviceType
        : clientContract?.commercialModel === 'Fee-for-Service'
        ? 'Fee-for-Service Recycling'
        : 'ITAD Revenue Share'
    );
    setScheduledPickupDate(fromSo?.scheduledPickupDate || new Date().toISOString().slice(0, 10));
    setFacilityLocation(
      fromSo?.facilityLocation ||
        (warehouses[0] ? `${warehouses[0].code} · ${warehouses[0].name}` : organization.facilityName)
    );
    setExpectedUnitCount(fromSo ? fromSo.expectedUnitCount : 25);
    setRevenueSharePct(
      fromSo?.revenueSharePct ??
        clientContract?.revSharePct ??
        defaultClient?.defaultRevSharePct ??
        organization.defaultRevSharePct
    );
    setLogisticsFee(
      fromSo?.logisticsFee ?? clientContract?.logisticsFlatFee ?? organization.defaultLogisticsFee
    );
    setProcessingFee(
      fromSo?.processingFee ??
        clientContract?.processingFeePerLot ??
        organization.defaultProcessingFee * 10
    );
    const slaTag = clientContract
      ? `[SLA: Audit ${clientContract.slaAuditDays}d | COD ${clientContract.slaCodDays}d | Stl ${clientContract.slaSettlementDays}d]`
      : '';
    setSlaNotes(
      fromSo
        ? `Converted from ${fromSo.orderNumber} (${initialDir === 'Inbound' ? 'Inbound Collection / Receiving' : 'Outbound Dispatch / Commodity Offtake'}). ${slaTag}`.trim()
        : slaTag
    );
    setShowModal(true);
  };

  const handleSwitchDirection = (dir: OrderDirection) => {
    setOrderDirection(dir);
    setOrderNumber(nextOrderNumberFor(dir));
    if (dir === 'Sales Order') {
      setParentSoNumber('');
    }
  };

  const handleSelectParentSo = (soNum: string) => {
    setParentSoNumber(soNum);
    const parent = salesOrdersList.find((s) => s.orderNumber === soNum);
    if (parent) {
      setClientId(parent.clientId);
      setServiceType(parent.serviceType);
      setFacilityLocation(parent.facilityLocation);
      setExpectedUnitCount(parent.expectedUnitCount);
      setRevenueSharePct(parent.revenueSharePct);
      setLogisticsFee(parent.logisticsFee);
      setProcessingFee(parent.processingFee);
    }
  };

  const handleClientSelect = (newClientId: string) => {
    setClientId(newClientId);
    const found = clients.find((c) => c.id === newClientId);
    if (found) {
      const prof = getClientContractProfile(uid, found);
      setRevenueSharePct(prof.revSharePct);
      setLogisticsFee(prof.logisticsFlatFee);
      setProcessingFee(prof.processingFeePerLot);
      if (prof.commercialModel === 'Fee-for-Service') {
        setServiceType('Fee-for-Service Recycling');
      } else {
        setServiceType('ITAD Revenue Share');
      }
      setSlaNotes(
        `[SLA: Audit ${prof.slaAuditDays}d | COD ${prof.slaCodDays}d | Stl ${prof.slaSettlementDays}d] Rate Card: ${prof.rateCardName}`
      );
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;
    setSaving(true);
    setNotice(null);
    try {
      const prefixTag =
        orderDirection === 'Sales Order'
          ? 'SALES ORDER · Commercial engagement (ready to convert to IN- Inbound or OUT- Outbound)'
          : parentSoNumber
          ? `[SO-REF: ${parentSoNumber}]`
          : '';
      const composedNotes = [prefixTag, slaNotes.trim()].filter(Boolean).join(' · ').slice(0, 500);

      await createOrder(uid, {
        orderNumber,
        clientId: client.id,
        clientName: client.companyName,
        serviceType,
        stage: 'Scheduled',
        scheduledPickupDate,
        facilityLocation,
        expectedUnitCount,
        receivedUnitCount: 0,
        totalWeightLbs: 0,
        revenueSharePct,
        logisticsFee,
        processingFee,
        slaNotes: composedNotes,
      });
      await onRefresh();
      setShowModal(false);
      setSelectedOrder(null);
      setNotice(
        orderDirection === 'Sales Order'
          ? `Sales Order ${orderNumber} created. Use "→ IN-" or "→ OUT-" to convert it into an Inbound or Outbound operational order.`
          : `${orderDirection} Order ${orderNumber} created${parentSoNumber ? ` from ${parentSoNumber}` : ''}.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (order: Order, nextStage: OrderStage) => {
    setSaving(true);
    try {
      await updateOrder(order.id, { stage: nextStage });
      await onRefresh();
      if (selectedOrder?.id === order.id) {
        setSelectedOrder({ ...order, stage: nextStage });
      }
    } finally {
      setSaving(false);
    }
  };

  const orderAssets = useMemo(() => {
    if (!selectedOrder) return [];
    return assets.filter((a) => a.orderId === selectedOrder.id);
  }, [selectedOrder, assets]);

  const soCount = salesOrdersList.length;
  const inCount = orders.filter((o) => getOrderDirection(o.orderNumber) === 'Inbound').length;
  const outCount = orders.filter((o) => getOrderDirection(o.orderNumber) === 'Outbound').length;

  return (
    <div className="space-y-5">
      {/* Commercial-to-Operational Order Lifecycle Strip */}
      <div className="bg-[#2A1F38] text-white rounded-lg px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#F2994A]">
            End-to-End Order Lifecycle · Sales Order First
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#E7DDF0]">
            <span className="font-mono font-bold text-white bg-[#4B3862] px-2 py-0.5 rounded">
              1. Sales Order (SO-)
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#B7A3DA]" />
            <span className="font-mono font-semibold text-emerald-300 bg-white/10 px-2 py-0.5 rounded">
              2a. Inbound Order (IN-) · Collection / Recycling
            </span>
            <span className="text-[#B7A3DA] text-[11px]">or</span>
            <span className="font-mono font-semibold text-sky-300 bg-white/10 px-2 py-0.5 rounded">
              2b. Outbound Order (OUT-) · Dispatch / Offtake
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#B7A3DA]" />
            <span className="text-[#E7DDF0]">3. Audit, COD, Settlement &amp; AR / Customer RCTI</span>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono shrink-0">
          <div>
            <span className="text-[#B7A3DA]">SO:</span>{' '}
            <strong className="text-white">{soCount}</strong>
          </div>
          <div>
            <span className="text-emerald-300">IN:</span>{' '}
            <strong className="text-white">{inCount}</strong>
          </div>
          <div>
            <span className="text-sky-300">OUT:</span>{' '}
            <strong className="text-white">{outCount}</strong>
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SO #, IN/OUT #, client, facility..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'ALL', label: `All (${orders.length})` },
                { id: 'Sales Order', label: `Sales Orders SO- (${soCount})` },
                { id: 'Inbound', label: `Inbound IN- (${inCount})` },
                { id: 'Outbound', label: `Outbound OUT- (${outCount})` },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDirectionFilter(d.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  directionFilter === d.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as 'ALL' | OrderStage)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="ALL">All Stages</option>
            {ORDER_STAGES.map((st) => (
              <option key={st} value={st}>
                Stage: {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcel(
                filtered.map((o) => ({
                  'Order #': o.orderNumber,
                  Type: getOrderDirection(o.orderNumber),
                  'Originating SO #':
                    getOrderDirection(o.orderNumber) === 'Sales Order'
                      ? o.orderNumber
                      : extractParentSoNumber(o.slaNotes) || 'Direct',
                  Client: o.clientName,
                  'Service Type': o.serviceType,
                  Stage: o.stage,
                  'Scheduled Date': o.scheduledPickupDate,
                  Facility: o.facilityLocation,
                  'Expected Units': o.expectedUnitCount,
                  'Received Units': o.receivedUnitCount,
                  'Weight (lbs)': o.totalWeightLbs,
                  'Rev Share %': o.revenueSharePct,
                  [`Logistics Fee (${organization.currency})`]: o.logisticsFee,
                  [`Processing Fee (${organization.currency})`]: o.processingFee,
                })),
                'Sales_IN_OUT_Orders',
                `${organization.workspaceCode}_Sales_IN_OUT_Orders`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => (clients.length === 0 ? onGoToClients() : openCreateModal('Sales Order'))}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {clients.length === 0 ? 'Add Client First' : 'New Sales Order (SO-)'}
          </button>
        </div>
      </div>

      {/* Orders Grid */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-800">
              {orders.length === 0 ? 'No Sales, Inbound, or Outbound orders yet' : 'No matching orders found'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {clients.length === 0
                ? 'Create a customer account first, then raise a Sales Order (SO-) and convert it into Inbound (IN-) or Outbound (OUT-) operational orders.'
                : 'Raise a commercial Sales Order (SO-) first, then convert it into an Inbound collection or Outbound dispatch order.'}
            </p>
            <button
              type="button"
              onClick={() => (clients.length === 0 ? onGoToClients() : openCreateModal('Sales Order'))}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {clients.length === 0 ? 'Go to Clients' : 'Create First Sales Order (SO-)'}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Order # / Type</th>
                  <th className="py-2.5 px-4">Originating SO / Link</th>
                  <th className="py-2.5 px-4">Client</th>
                  <th className="py-2.5 px-4">Service &amp; Date</th>
                  <th className="py-2.5 px-4">Pipeline Stage</th>
                  <th className="py-2.5 px-4">SLA Turnaround</th>
                  <th className="py-2.5 px-4 text-right">Units / Weight</th>
                  <th className="py-2.5 px-5 text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((order) => {
                  const dir = getOrderDirection(order.orderNumber);
                  const parentSo = extractParentSoNumber(order.slaNotes);
                  const spawned = dir === 'Sales Order' ? spawnedBySo[order.orderNumber] || [] : [];
                  const orderClient = clients.find((c) => c.id === order.clientId);
                  const orderContract = orderClient
                    ? getClientContractProfile(uid, orderClient)
                    : undefined;
                  const slaSnap = computeOrderSlaStatus(order, orderContract);
                  const hasVariance =
                    dir !== 'Sales Order' &&
                    order.stage !== 'Scheduled' &&
                    order.receivedUnitCount !== order.expectedUnitCount;

                  return (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedOrder(order)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {order.orderNumber}
                        </div>
                        <div
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            dir === 'Sales Order'
                              ? 'text-[#4B3862]'
                              : dir === 'Outbound'
                              ? 'text-sky-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {dir}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {dir === 'Sales Order' ? (
                          spawned.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {spawned.map((child) => (
                                <span
                                  key={child.id}
                                  className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                    getOrderDirection(child.orderNumber) === 'Outbound'
                                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  }`}
                                >
                                  → {child.orderNumber}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-700 font-medium">
                              Awaiting IN / OUT conversion
                            </span>
                          )
                        ) : parentSo ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#4B3862] bg-[#FAF6FF] border border-[#E7DDF0] px-2 py-0.5 rounded">
                            <Link2 className="w-3 h-3" />
                            {parentSo}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Direct order</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">{order.clientName}</td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{order.serviceType}</div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-500">
                          {order.scheduledPickupDate || '—'}
                        </div>
                      </td>
                      <td
                        className="py-3 px-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={order.stage}
                          disabled={saving || order.stage === 'Settled'}
                          onChange={(e) => handleStageChange(order, e.target.value as OrderStage)}
                          className="text-xs font-semibold text-slate-800 bg-transparent border border-slate-200 rounded px-2 py-1 focus:outline-none focus:border-[#4B3862] disabled:opacity-60"
                        >
                          {ORDER_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {dir === 'Sales Order' ? (
                          <span className="text-[11px] text-slate-500">
                            {orderContract
                              ? `SLA ${orderContract.slaAuditDays}d / ${orderContract.slaCodDays}d / ${orderContract.slaSettlementDays}d`
                              : 'Commercial SO'}
                          </span>
                        ) : slaSnap.status === 'Completed' ? (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            Settled · Closed
                          </span>
                        ) : slaSnap.status === 'Breached' ? (
                          <div>
                            <div className="text-[11px] font-semibold text-red-700">
                              Breached · {slaSnap.activeMilestone}
                            </div>
                            <div className="text-[10px] font-mono text-red-600">
                              +{Math.abs(slaSnap.daysRemaining)}d overdue
                            </div>
                          </div>
                        ) : slaSnap.status === 'Due Soon' ? (
                          <div>
                            <div className="text-[11px] font-semibold text-amber-700">
                              Due Soon · {slaSnap.activeMilestone}
                            </div>
                            <div className="text-[10px] font-mono text-amber-600">
                              {slaSnap.daysRemaining}d remaining
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-[11px] font-semibold text-emerald-700">
                              On Track · {slaSnap.activeMilestone}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {slaSnap.daysRemaining}d left
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className={hasVariance ? 'text-amber-700 font-semibold' : 'text-slate-800'}>
                          {dir === 'Sales Order'
                            ? `${order.expectedUnitCount} est.`
                            : `${order.receivedUnitCount} / ${order.expectedUnitCount}`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatWeight(order.totalWeightLbs, organization.weightUnit)}
                        </div>
                      </td>
                      <td
                        className="py-3 px-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          {dir === 'Sales Order' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openCreateModal('Inbound', order)}
                                title="Convert Sales Order into Inbound Order (IN-)"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 cursor-pointer"
                              >
                                <ArrowDownLeft className="w-3 h-3" />
                                → IN-
                              </button>
                              <button
                                type="button"
                                onClick={() => openCreateModal('Outbound', order)}
                                title="Convert Sales Order into Outbound Order (OUT-)"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 cursor-pointer"
                              >
                                <ArrowUpRight className="w-3 h-3" />
                                → OUT-
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-[#4B3862] cursor-pointer"
                          >
                            Inspect
                            <ChevronRight className="w-3.5 h-3.5" />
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

      {/* Order Detail Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
          <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  {getOrderDirection(selectedOrder.orderNumber)} · {selectedOrder.clientName}
                </p>
                <h3 className="font-display font-mono text-lg font-bold text-slate-900">
                  {selectedOrder.orderNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* If Sales Order, show prominent Convert to IN- / OUT- panel */}
              {getOrderDirection(selectedOrder.orderNumber) === 'Sales Order' && (
                <div className="p-4 rounded-lg bg-[#FAF6FF] border border-[#E7DDF0] space-y-3">
                  <div>
                    <h4 className="text-xs font-bold text-[#2A1F38]">
                      Convert Sales Order to Operational Order
                    </h4>
                    <p className="text-xs text-[#5B5367] mt-0.5">
                      Spawn a linked Inbound (IN-) collection/recycling job or Outbound (OUT-) dispatch/offtake order inheriting client, warehouse, and fee terms from {selectedOrder.orderNumber}.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openCreateModal('Inbound', selectedOrder)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 cursor-pointer"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5" />
                      Convert to Inbound Order (IN-)
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateModal('Outbound', selectedOrder)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-700 rounded-md hover:bg-sky-800 cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      Convert to Outbound Order (OUT-)
                    </button>
                  </div>
                  {(spawnedBySo[selectedOrder.orderNumber] || []).length > 0 && (
                    <div className="pt-2 border-t border-[#E7DDF0]">
                      <div className="text-[11px] font-semibold text-[#4B3862] mb-1.5">
                        Spawned Operational Orders ({spawnedBySo[selectedOrder.orderNumber].length}):
                      </div>
                      <div className="space-y-1.5">
                        {spawnedBySo[selectedOrder.orderNumber].map((child) => (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => setSelectedOrder(child)}
                            className="w-full text-left px-3 py-2 bg-white border border-slate-200 rounded flex items-center justify-between text-xs hover:border-[#4B3862] cursor-pointer"
                          >
                            <span className="font-mono font-semibold text-slate-900">
                              {child.orderNumber}{' '}
                              <span className="font-sans font-normal text-slate-500">
                                ({getOrderDirection(child.orderNumber)} · {child.stage})
                              </span>
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* If IN- or OUT-, show parent SO link */}
              {getOrderDirection(selectedOrder.orderNumber) !== 'Sales Order' &&
                extractParentSoNumber(selectedOrder.slaNotes) && (
                  <div className="px-4 py-3 rounded-md bg-[#FAF6FF] border border-[#E7DDF0] flex items-center justify-between text-xs">
                    <span className="text-[#4B3862] font-medium inline-flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5" />
                      Originated from Sales Order:
                    </span>
                    <span className="font-mono font-bold text-[#2A1F38]">
                      {extractParentSoNumber(selectedOrder.slaNotes)}
                    </span>
                  </div>
                )}

              <dl className="grid grid-cols-2 gap-4 text-xs border-b border-slate-200 pb-5">
                <div>
                  <dt className="text-slate-500">Service Type</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{selectedOrder.serviceType}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Processing Facility</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{selectedOrder.facilityLocation}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Unit Reconciliation</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {selectedOrder.receivedUnitCount} received / {selectedOrder.expectedUnitCount} expected
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Total Lot Weight</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {formatWeight(selectedOrder.totalWeightLbs, organization.weightUnit)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Logistics &amp; Audit Fees</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {formatMoney(selectedOrder.logisticsFee, organization.currency)} +{' '}
                    {formatMoney(selectedOrder.processingFee, organization.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Client Revenue Share</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {selectedOrder.revenueSharePct}%
                  </dd>
                </div>
              </dl>

              {selectedOrder.slaNotes && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 mb-1">SLA &amp; Chain of Custody Notes</h4>
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-3">
                    {selectedOrder.slaNotes}
                  </p>
                </div>
              )}

              {getOrderDirection(selectedOrder.orderNumber) !== 'Sales Order' && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Serialized Assets &amp; Commodity Lots ({orderAssets.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedOrder.id;
                        setSelectedOrder(null);
                        onGoToReceiving(id);
                      }}
                      className="text-xs font-semibold text-[#4B3862] hover:text-[#3A2A4F] cursor-pointer"
                    >
                      + Scan Units into Order
                    </button>
                  </div>

                  {orderAssets.length === 0 ? (
                    <p className="text-xs text-slate-500 border border-dashed border-slate-200 rounded-md p-4 text-center">
                      No serialized assets scanned under this order yet.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-md divide-y divide-slate-200">
                      {orderAssets.map((a) => (
                        <div key={a.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-slate-900">
                              {a.assetTag} · <span className="font-sans font-medium">{a.manufacturer} {a.model}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">
                              S/N {a.serialNumber} · {a.grade} · Bin {a.binLocation}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono tabular-nums font-semibold text-slate-900">
                              {formatMoney(a.soldPrice > 0 ? a.soldPrice : a.estimatedValue, organization.currency)}
                            </div>
                            <div className="text-[11px] text-slate-500">{a.disposition}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Convert Order Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                {orderDirection === 'Sales Order'
                  ? 'Create Originating Sales Order (SO-)'
                  : parentSoNumber
                  ? `Convert ${parentSoNumber} → ${orderDirection} Order`
                  : `Create ${orderDirection} Operational Order`}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Order Stage / Naming Convention (Starts at SO- → converts to IN- or OUT-)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Sales Order', 'Inbound', 'Outbound'] as OrderDirection[]).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => handleSwitchDirection(dir)}
                      className={`px-2.5 py-2 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                        orderDirection === dir
                          ? 'bg-[#4B3862] text-white border-[#4B3862]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {dir === 'Sales Order'
                        ? '1. Sales Order (SO-)'
                        : dir === 'Inbound'
                        ? '2a. Inbound (IN-)'
                        : '2b. Outbound (OUT-)'}
                    </button>
                  ))}
                </div>
              </div>

              {orderDirection !== 'Sales Order' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Originating Sales Order (SO-) Reference
                  </label>
                  <select
                    value={parentSoNumber}
                    onChange={(e) => handleSelectParentSo(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                  >
                    <option value="">Standalone (No Parent SO)</option>
                    {salesOrdersList.map((so) => (
                      <option key={so.id} value={so.orderNumber}>
                        {so.orderNumber} — {so.clientName} ({so.serviceType})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Order Number ({orderDirection === 'Sales Order' ? 'SO-*' : orderDirection === 'Inbound' ? 'IN-*' : 'OUT-*'}) *
                  </label>
                  <input
                    type="text"
                    required
                    value={orderNumber}
                    onChange={(e) =>
                      setOrderNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client / Buyer Account *
                  </label>
                  <select
                    required
                    value={clientId}
                    onChange={(e) => handleClientSelect(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName} ({c.accountCode})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Commercial / Service Type
                  </label>
                  <select
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value as ServiceType)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {SERVICE_TYPES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {orderDirection === 'Outbound' ? 'Scheduled Dispatch Date' : 'Scheduled Date'}
                  </label>
                  <input
                    type="date"
                    value={scheduledPickupDate}
                    onChange={(e) => setScheduledPickupDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Facility / Warehouse *
                  </label>
                  <input
                    type="text"
                    required
                    value={facilityLocation}
                    onChange={(e) => setFacilityLocation(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expected Units / Bins
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={expectedUnitCount}
                    onChange={(e) => setExpectedUnitCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Rev Share (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={revenueSharePct}
                    onChange={(e) => setRevenueSharePct(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Logistics ({organization.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={logisticsFee}
                    onChange={(e) => setLogisticsFee(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Audit Fee ({organization.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={processingFee}
                    onChange={(e) => setProcessingFee(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Commercial / SLA &amp; Chain-of-Custody Notes
                </label>
                <textarea
                  rows={2}
                  maxLength={440}
                  value={slaNotes}
                  onChange={(e) => setSlaNotes(e.target.value)}
                  placeholder="Customer PO #, RCTI buyer arrangement, dock hours, or NIST purge requirements..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? 'Saving...'
                    : orderDirection === 'Sales Order'
                    ? 'Create Sales Order (SO-)'
                    : `Create ${orderDirection} Order`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
