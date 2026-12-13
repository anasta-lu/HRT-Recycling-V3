import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  ShoppingBag,
  Truck,
  X,
  ShieldCheck,
  Plus,
  AlertTriangle,
} from 'lucide-react';
import {
  Asset,
  CONTROLLED_MATERIAL_GROUPS,
  ControlledMaterialGroupCode,
  formatMoney,
  FulfillmentStatus,
  Organization,
  SALES_CHANNELS,
  SalesChannel,
  SalesOrder,
  Vendor,
} from '../types/erp';
import { createSalesOrder, updateAsset, updateSalesOrder } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';
import {
  DownstreamCertRecord,
  getDownstreamComplianceRegister,
  saveDownstreamCertRecord,
} from '../lib/workflowConfig';

interface Props {
  uid: string;
  organization: Organization;
  assets: Asset[];
  salesOrders: SalesOrder[];
  vendors?: Vendor[];
  onRefresh: () => Promise<void>;
}

const FULFILLMENT_STEPS: FulfillmentStatus[] = ['Allocated', 'Packed', 'Shipped', 'Delivered'];

export function RemarketingView({
  uid,
  organization,
  assets,
  salesOrders,
  vendors = [],
  onRefresh,
}: Props) {
  const [tab, setTab] = useState<'stock' | 'sales' | 'downstream'>('stock');
  const [sellingAsset, setSellingAsset] = useState<Asset | null>(null);
  const [downstreamVersion, setDownstreamVersion] = useState(0);
  const [showDownstreamModal, setShowDownstreamModal] = useState(false);
  const [dsVendorName, setDsVendorName] = useState('');
  const [dsR2Cert, setDsR2Cert] = useState('R2V3-AU-');
  const [dsAsCert, setDsAsCert] = useState('AS5377-');
  const [dsIsoCert, setDsIsoCert] = useState('ISO14001-');
  const [dsEpaLic, setDsEpaLic] = useState('EPA-NSW-');
  const [dsExpiry, setDsExpiry] = useState('2027-12-31');
  const [dsGroups, setDsGroups] = useState<ControlledMaterialGroupCode[]>([
    'GRP-METALS',
    'GRP-NON-NTCRS',
  ]);

  const downstreamRegister = useMemo(
    () => getDownstreamComplianceRegister(uid, vendors),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uid, vendors, downstreamVersion]
  );

  const handleAddDownstreamCert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dsVendorName.trim()) return;
    const daysLeft = Math.floor((new Date(dsExpiry).getTime() - Date.now()) / 86400000);
    const rec: DownstreamCertRecord = {
      vendorId: `dsv_${Date.now().toString(36)}`,
      vendorName: dsVendorName.trim(),
      r2v3CertNumber: dsR2Cert.trim() || 'R2V3-PENDING',
      asNzs5377Cert: dsAsCert.trim() || 'AS5377-PENDING',
      iso14001Cert: dsIsoCert.trim() || 'ISO14001-PENDING',
      epaLicenseNumber: dsEpaLic.trim() || 'EPA-PENDING',
      certExpiryDate: dsExpiry,
      permittedGroups: dsGroups.length > 0 ? dsGroups : ['GRP-METALS'],
      auditStatus:
        daysLeft < 0 ? 'Audit Required' : daysLeft <= 60 ? 'Expiring Soon' : 'Approved',
      lastAuditDate: new Date().toISOString().slice(0, 10),
    };
    saveDownstreamCertRecord(uid, rec);
    setDownstreamVersion((v) => v + 1);
    setShowDownstreamModal(false);
    setDsVendorName('');
  };
  const [buyerName, setBuyerName] = useState('');
  const [channel, setChannel] = useState<SalesChannel>('Direct B2B');
  const [salePrice, setSalePrice] = useState(0);
  const [channelFee, setChannelFee] = useState(0);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [saving, setSaving] = useState(false);

  const remarketableAssets = useMemo(() => {
    return assets.filter(
      (a) =>
        (a.disposition === 'In Stock' || a.disposition === 'Listed') &&
        (a.wipeStatus === 'Passed' || a.wipeStatus === 'Not Required')
    );
  }, [assets]);

  const summary = useMemo(() => {
    const grossSales = salesOrders.reduce((s, o) => s + o.salePrice, 0);
    const totalFees = salesOrders.reduce((s, o) => s + o.channelFee, 0);
    const netProceeds = salesOrders.reduce((s, o) => s + o.netProceeds, 0);
    return { grossSales, totalFees, netProceeds };
  }, [salesOrders]);

  const handleListOnChannel = async (asset: Asset, targetChannel: SalesChannel) => {
    setSaving(true);
    try {
      await updateAsset(asset.id, {
        disposition: 'Listed',
        salesChannel: targetChannel,
      });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const openSellModal = (asset: Asset) => {
    setSellingAsset(asset);
    setBuyerName('');
    const ch = (SALES_CHANNELS.includes(asset.salesChannel as SalesChannel)
      ? asset.salesChannel
      : 'Direct B2B') as SalesChannel;
    setChannel(ch);
    setSalePrice(asset.estimatedValue || 0);
    setChannelFee(ch === 'eBay Enterprise' || ch === 'Amazon Renewed' ? Math.round((asset.estimatedValue || 0) * 0.08) : 0);
    setTrackingNumber('');
  };

  const handleCompleteSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellingAsset) return;
    setSaving(true);
    try {
      const soNumber = `SO-2026-${4101 + salesOrders.length}`;
      await createSalesOrder(uid, {
        soNumber,
        assetId: sellingAsset.id,
        assetTag: sellingAsset.assetTag,
        serialNumber: sellingAsset.serialNumber,
        itemSummary: `${sellingAsset.manufacturer} ${sellingAsset.model} (${sellingAsset.grade})`,
        orderId: sellingAsset.orderId,
        buyerName,
        channel,
        salePrice,
        channelFee,
        netProceeds: salePrice - channelFee,
        fulfillmentStatus: trackingNumber.trim() ? 'Shipped' : 'Allocated',
        trackingNumber,
      });

      await updateAsset(sellingAsset.id, {
        disposition: 'Sold',
        soldPrice: salePrice,
        salesChannel: channel,
      });

      await onRefresh();
      setSellingAsset(null);
      setTab('sales');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFulfillment = async (so: SalesOrder, status: FulfillmentStatus) => {
    setSaving(true);
    try {
      await updateSalesOrder(so.id, { fulfillmentStatus: status });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Financial Metrics Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Ready to Remarket</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {remarketableAssets.length}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Sanitized &amp; resale-eligible</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Gross Resale Revenue</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {formatMoney(summary.grossSales, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{salesOrders.length} sales orders</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Marketplace Fees</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-700 mt-1">
            {formatMoney(summary.totalFees, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Channel commissions</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Net Remarketing Proceeds</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {formatMoney(summary.netProceeds, organization.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Feeds client settlement pool</p>
        </div>
      </div>

      {/* Mode Switcher & Excel Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'stock' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Remarketable Stock ({remarketableAssets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sales')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'sales' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Remarketing Fulfillment ({salesOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('downstream')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'downstream'
                ? 'bg-white text-[#4B3862] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Downstream Compliance Register ({downstreamRegister.length})
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tab === 'downstream' && (
            <button
              type="button"
              onClick={() => setShowDownstreamModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Approve Downstream Processor
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (tab === 'stock') {
                exportToExcel(
                  remarketableAssets.map((a) => ({
                    'Asset Tag': a.assetTag,
                    'Serial Number': a.serialNumber,
                    Equipment: `${a.manufacturer} ${a.model}`,
                    Grade: a.grade,
                    Warehouse: a.warehouseCode || 'HQ',
                    Bin: a.binLocation,
                    Channel: a.salesChannel || 'Unlisted',
                    [`Est Resale (${organization.currency})`]: a.estimatedValue,
                  })),
                  'Remarketable Stock',
                  `${organization.workspaceCode}_Remarketable_Stock`
                );
              } else if (tab === 'sales') {
                exportToExcel(
                  salesOrders.map((s) => ({
                    'SO #': s.soNumber,
                    'Asset Tag': s.assetTag,
                    Serial: s.serialNumber,
                    Item: s.itemSummary,
                    Buyer: s.buyerName,
                    Channel: s.channel,
                    [`Sale Price (${organization.currency})`]: s.salePrice,
                    'Channel Fee': s.channelFee,
                    'Net Proceeds': s.netProceeds,
                    Status: s.fulfillmentStatus,
                    Tracking: s.trackingNumber,
                  })),
                  'Sales Orders',
                  `${organization.workspaceCode}_Sales_Orders`
                );
              } else {
                exportToExcel(
                  downstreamRegister.map((d) => ({
                    'Downstream Recycler': d.vendorName,
                    'R2v3 Cert #': d.r2v3CertNumber,
                    'AS/NZS 5377 Cert #': d.asNzs5377Cert,
                    'ISO 14001 Cert #': d.iso14001Cert,
                    'EPA License': d.epaLicenseNumber,
                    'Permitted Groups': d.permittedGroups.join(', '),
                    'Cert Expiry': d.certExpiryDate,
                    'Last Audit': d.lastAuditDate,
                    'Compliance Status': d.auditStatus,
                  })),
                  'Downstream Compliance',
                  `${organization.workspaceCode}_Downstream_Compliance`
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {tab === 'stock' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {remarketableAssets.length === 0 ? (
            <div className="p-12 text-center">
              <ShoppingBag className="w-7 h-7 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-800">No cleared units ready for resale</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Assets appear here automatically once received in stock and verified Passed in Data Sanitization.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">Asset Tag / S/N</th>
                    <th className="py-2.5 px-4">Hardware &amp; Grade</th>
                    <th className="py-2.5 px-4">Bin</th>
                    <th className="py-2.5 px-4">Channel Listing</th>
                    <th className="py-2.5 px-4 text-right">Est. Resale</th>
                    <th className="py-2.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {remarketableAssets.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{a.assetTag}</div>
                        <div className="font-mono text-[11px] text-slate-500">{a.serialNumber}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {a.manufacturer} {a.model}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {a.grade} {a.specs ? `· ${a.specs}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{a.binLocation}</td>
                      <td className="py-3 px-4">
                        <select
                          value={a.salesChannel || ''}
                          disabled={saving}
                          onChange={(e) => {
                            if (e.target.value) {
                              handleListOnChannel(a, e.target.value as SalesChannel);
                            }
                          }}
                          className="text-xs bg-white border border-slate-200 rounded px-2 py-1"
                        >
                          <option value="">Unlisted (In Stock)</option>
                          {SALES_CHANNELS.map((ch) => (
                            <option key={ch} value={ch}>
                              Listed · {ch}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(a.estimatedValue, organization.currency)}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openSellModal(a)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded hover:bg-[#4B3862] transition-colors cursor-pointer"
                        >
                          Record Sale
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'downstream' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Approved Downstream Recycling Chain-of-Custody Register (R2v3 &amp; AS/NZS 5377)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Every outbound commodity stream (OUT-) and hazardous battery load must route exclusively to an audited downstream processor with valid certifications.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Downstream Processor / Smelter</th>
                  <th className="py-2.5 px-4">R2v3 / AS/NZS 5377 / ISO 14001</th>
                  <th className="py-2.5 px-4">EPA License</th>
                  <th className="py-2.5 px-4">Permitted Material Groups</th>
                  <th className="py-2.5 px-4">Cert Expiry</th>
                  <th className="py-2.5 px-5 text-right">Audit Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {downstreamRegister.map((d) => (
                  <tr key={d.vendorId} className="hover:bg-slate-50">
                    <td className="py-3 px-5">
                      <div className="font-semibold text-slate-900">{d.vendorName}</div>
                      <div className="text-[11px] text-slate-500">
                        Last due-diligence audit: {d.lastAuditDate}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                      <div>{d.r2v3CertNumber}</div>
                      <div className="text-slate-500">
                        {d.asNzs5377Cert} · {d.iso14001Cert}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {d.epaLicenseNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#4B3862]">
                      {d.permittedGroups.join(' · ')}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {d.certExpiryDate}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {d.auditStatus === 'Approved' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Approved
                        </span>
                      ) : d.auditStatus === 'Expiring Soon' ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Expiring Soon
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Audit Required
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showDownstreamModal && (
            <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
              <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Approve Downstream Recycling Processor
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowDownstreamModal(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form onSubmit={handleAddDownstreamCert} className="p-6 space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Downstream Processor / Refinery Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={dsVendorName}
                      onChange={(e) => setDsVendorName(e.target.value)}
                      placeholder="e.g., Pacific Precious Metals Refining Pty Ltd"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">R2v3 Cert #</label>
                      <input
                        type="text"
                        value={dsR2Cert}
                        onChange={(e) => setDsR2Cert(e.target.value)}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        AS/NZS 5377 Cert #
                      </label>
                      <input
                        type="text"
                        value={dsAsCert}
                        onChange={(e) => setDsAsCert(e.target.value)}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">ISO 14001 #</label>
                      <input
                        type="text"
                        value={dsIsoCert}
                        onChange={(e) => setDsIsoCert(e.target.value)}
                        className="w-full px-2.5 py-2 font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">EPA License #</label>
                      <input
                        type="text"
                        value={dsEpaLic}
                        onChange={(e) => setDsEpaLic(e.target.value)}
                        className="w-full px-2.5 py-2 font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Cert Expiry *</label>
                      <input
                        type="date"
                        required
                        value={dsExpiry}
                        onChange={(e) => setDsExpiry(e.target.value)}
                        className="w-full px-2.5 py-2 font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">
                      Permitted Controlled Material Groups
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {CONTROLLED_MATERIAL_GROUPS.map((g) => {
                        const checked = dsGroups.includes(g.code);
                        return (
                          <label
                            key={g.code}
                            className="flex items-center gap-2 p-2 border border-slate-200 rounded cursor-pointer hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setDsGroups((prev) =>
                                  checked
                                    ? prev.filter((c) => c !== g.code)
                                    : [...prev, g.code]
                                )
                              }
                            />
                            <span className="truncate">
                              <strong className="font-mono">{g.code}</strong> · {g.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDownstreamModal(false)}
                      className="px-3.5 py-2 border border-slate-300 rounded-md text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
                    >
                      Save Approved Processor
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {salesOrders.length === 0 ? (
            <div className="p-12 text-center">
              <Truck className="w-7 h-7 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-800">No sales orders recorded yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Record a sale from Remarketable Stock to generate fulfillment tracking and net recovery revenue.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-5">SO #</th>
                    <th className="py-2.5 px-4">Item &amp; Serial</th>
                    <th className="py-2.5 px-4">Buyer / Channel</th>
                    <th className="py-2.5 px-4">Fulfillment</th>
                    <th className="py-2.5 px-4">Tracking #</th>
                    <th className="py-2.5 px-4 text-right">Sale Price</th>
                    <th className="py-2.5 px-5 text-right">Net Proceeds</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {salesOrders.map((so) => (
                    <tr key={so.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {so.soNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{so.itemSummary}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {so.assetTag} · S/N {so.serialNumber}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{so.buyerName}</div>
                        <div className="text-[11px] text-slate-500">{so.channel}</div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={so.fulfillmentStatus}
                          disabled={saving || so.fulfillmentStatus === 'Delivered'}
                          onChange={(e) =>
                            handleUpdateFulfillment(so, e.target.value as FulfillmentStatus)
                          }
                          className="text-xs font-semibold bg-white border border-slate-200 rounded px-2 py-1 disabled:opacity-60"
                        >
                          {FULFILLMENT_STEPS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {so.trackingNumber || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatMoney(so.salePrice, organization.currency)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                        {formatMoney(so.netProceeds, organization.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Record Sale Modal */}
      {sellingAsset && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono text-slate-500">{sellingAsset.assetTag}</p>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Create Remarketing Sales Order
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSellingAsset(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCompleteSale} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Buyer / Broker Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="e.g., Cascade Tech Brokers LLC"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sales Channel
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as SalesChannel)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {SALES_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sale Price ({organization.currency}) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={salePrice}
                    onChange={(e) => setSalePrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Channel Fee ({organization.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={channelFee}
                    onChange={(e) => setChannelFee(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Carrier Tracking # (Optional)
                </label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="1Z999AA10123456784"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between text-xs">
                <span className="text-slate-600">Net Proceeds</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700">
                  {formatMoney(salePrice - channelFee, organization.currency)}
                </span>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSellingAsset(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Recording...' : 'Complete Sales Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
