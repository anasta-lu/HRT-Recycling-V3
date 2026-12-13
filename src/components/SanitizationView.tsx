import React, { useMemo, useState } from 'react';
import { ShieldCheck, ShieldAlert, FileText, Printer, X, Search } from 'lucide-react';
import {
  Asset,
  formatTimestamp,
  Order,
  Organization,
  WipeStatus,
} from '../types/erp';
import { updateAsset } from '../lib/erpService';

interface Props {
  organization: Organization;
  orders: Order[];
  assets: Asset[];
  onRefresh: () => Promise<void>;
}

export function SanitizationView({ organization, orders, assets, onRefresh }: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WipeStatus>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [certOrderId, setCertOrderId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (statusFilter !== 'ALL' && a.wipeStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        a.assetTag.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        a.orderNumber.toLowerCase().includes(q) ||
        a.clientName.toLowerCase().includes(q) ||
        a.certificateId.toLowerCase().includes(q)
      );
    });
  }, [assets, search, statusFilter]);

  const counts = useMemo(() => {
    return {
      passed: assets.filter((a) => a.wipeStatus === 'Passed').length,
      pending: assets.filter((a) => a.wipeStatus === 'Pending' || a.wipeStatus === 'In Progress').length,
      failed: assets.filter((a) => a.wipeStatus === 'Failed').length,
    };
  }, [assets]);

  const handleMarkPassed = async (asset: Asset, physicalShred = false) => {
    setBusyId(asset.id);
    try {
      const certId =
        asset.certificateId ||
        `COD-2026-${asset.assetTag.replace(/[^A-Z0-9]/g, '').slice(-5)}`;
      await updateAsset(asset.id, {
        wipeMethod: physicalShred ? 'Physical Shredding' : asset.wipeMethod,
        wipeTool: physicalShred ? 'Physical Media Shredder' : asset.wipeTool || 'Blancco Drive Eraser',
        wipeStatus: 'Passed',
        certificateId: certId,
        disposition: physicalShred
          ? 'Downstream Recycle'
          : asset.disposition === 'Quarantine' || asset.disposition === 'Intake Queue'
          ? 'In Stock'
          : asset.disposition,
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkFailed = async (asset: Asset) => {
    setBusyId(asset.id);
    try {
      await updateAsset(asset.id, {
        wipeStatus: 'Failed',
        disposition: 'Quarantine',
        certificateId: '',
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const certOrder = orders.find((o) => o.id === certOrderId) || null;
  const certAssets = useMemo(
    () =>
      certOrderId
        ? assets.filter((a) => a.orderId === certOrderId && a.wipeStatus === 'Passed')
        : [],
    [assets, certOrderId]
  );

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Verified Erasure / Destruction</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {counts.passed}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Eligible for Certificate of Data Destruction</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Wipe Queue (Pending / Active)</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
            {counts.pending}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Awaiting Blancco / BitRaser verification</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 font-medium">Failed Erasure (Quarantine)</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
            {counts.failed}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Requires physical drive shredding &amp; log</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[240px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search serial, asset tag, COD #, order..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['ALL', 'Pending', 'Passed', 'Failed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'ALL' ? 'All Assets' : st}
              </button>
            ))}
          </div>
        </div>

        {orders.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <select
              value={certOrderId || ''}
              onChange={(e) => setCertOrderId(e.target.value || null)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="">Generate COD by Order...</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  COD · {o.orderNumber} ({o.clientName})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Compliance Grid */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            No serialized assets match the current sanitization filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Asset Tag / S/N</th>
                  <th className="py-2.5 px-4">Order / Client</th>
                  <th className="py-2.5 px-4">Method &amp; Tool</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Certificate #</th>
                  <th className="py-2.5 px-5 text-right">Compliance Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900">{a.assetTag}</div>
                      <div className="font-mono text-[11px] text-slate-500">{a.serialNumber}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-slate-800">{a.orderNumber}</div>
                      <div className="text-[11px] text-slate-500">{a.clientName}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{a.wipeMethod}</div>
                      <div className="text-[11px] text-slate-500">{a.wipeTool || '—'}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          a.wipeStatus === 'Passed'
                            ? 'text-emerald-700'
                            : a.wipeStatus === 'Failed'
                            ? 'text-red-700'
                            : a.wipeStatus === 'Pending' || a.wipeStatus === 'In Progress'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {a.wipeStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {a.certificateId || '—'}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        {a.wipeStatus !== 'Passed' && a.wipeStatus !== 'Not Required' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === a.id}
                              onClick={() => handleMarkPassed(a, false)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Verify Pass
                            </button>
                            <button
                              type="button"
                              disabled={busyId === a.id}
                              onClick={() => handleMarkPassed(a, true)}
                              className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                            >
                              Log Shred
                            </button>
                          </>
                        )}
                        {a.wipeStatus === 'Pending' && (
                          <button
                            type="button"
                            disabled={busyId === a.id}
                            onClick={() => handleMarkFailed(a)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Fail
                          </button>
                        )}
                        {a.wipeStatus === 'Passed' && (
                          <button
                            type="button"
                            onClick={() => setCertOrderId(a.orderId)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 hover:text-[#4B3862] cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            View COD
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Official Australian AS/NZS 5377:2013 Certificate of Destruction / Certificate of Recycling Modal */}
      {certOrder && (
        <AustralianComplianceCertModal
          organization={organization}
          certOrder={certOrder}
          orderAssets={assets.filter((a) => a.orderId === certOrder.id)}
          passedAssets={certAssets}
          onClose={() => setCertOrderId(null)}
        />
      )}
    </div>
  );
}

interface CertModalProps {
  organization: Organization;
  certOrder: Order;
  orderAssets: Asset[];
  passedAssets: Asset[];
  onClose: () => void;
}

function AustralianComplianceCertModal({
  organization,
  certOrder,
  orderAssets,
  passedAssets,
  onClose,
}: CertModalProps) {
  const [certMode, setCertMode] = useState<'destruction' | 'recycling'>('destruction');

  // Build Summary of Material Received in kg (Net, Gross, Tare) matching AS/NZS 5377 audit format
  const materialRows = useMemo(() => {
    const source = orderAssets.length > 0 ? orderAssets : passedAssets;
    return source.map((a) => {
      const netKg = Math.round((a.weightLbs || 0) * 0.453592 * 100) / 100;
      const tareKg =
        a.grade === 'Scrap / Harvest' ? Math.round(Math.max(1, netKg * 0.28) * 100) / 100 : 0;
      const grossKg = Math.round((netKg + tareKg) * 100) / 100;
      return {
        id: a.id,
        commodity: a.model,
        group: a.manufacturer,
        count: 1,
        unitCount: 1,
        netKg,
        grossKg,
        tareKg,
        serialNumber: a.serialNumber,
        wipeMethod: a.wipeMethod,
        certificateId: a.certificateId,
      };
    });
  }, [orderAssets, passedAssets]);

  const totals = useMemo(() => {
    return materialRows.reduce(
      (acc, r) => ({
        count: acc.count + r.count,
        unitCount: acc.unitCount + r.unitCount,
        netKg: Math.round((acc.netKg + r.netKg) * 100) / 100,
        grossKg: Math.round((acc.grossKg + r.grossKg) * 100) / 100,
        tareKg: Math.round((acc.tareKg + r.tareKg) * 100) / 100,
      }),
      { count: 0, unitCount: 0, netKg: 0, grossKg: 0, tareKg: 0 }
    );
  }, [materialRows]);

  const poMatch = certOrder.slaNotes.match(/PO#\s*([A-Z0-9-]+)/i);
  const bolMatch = certOrder.slaNotes.match(/(BOL-[A-Z0-9-]+)/i);
  const poNumber = poMatch ? poMatch[1] : 'N/A';
  const bolNumber = bolMatch ? bolMatch[1] : `BOL-0000${certOrder.orderNumber.replace(/[^0-9]/g, '') || '27418'}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-lg overflow-hidden my-8">
        <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50 no-print">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setCertMode('destruction')}
              className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer ${
                certMode === 'destruction' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Certificate of Destruction
            </button>
            <button
              type="button"
              onClick={() => setCertMode('recycling')}
              className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer ${
                certMode === 'recycling' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Certificate of Recycling (R2v3)
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 space-y-6">
          {/* Top Header Metadata for Australian AS/NZS 5377 Compliance Certificates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-b border-slate-300 pb-5 text-xs">
            <div className="space-y-1">
              <div className="font-display text-2xl font-extrabold tracking-tight text-slate-700 mb-2">
                {organization.companyName}
              </div>
              <div className="grid grid-cols-2 gap-x-2">
                <span className="font-semibold text-slate-600">Date of Delivery:</span>
                <span className="font-mono text-slate-900">{certOrder.scheduledPickupDate || formatTimestamp(certOrder.createdAt)}</span>
                <span className="font-semibold text-slate-600">Order Number:</span>
                <span className="font-mono font-bold text-slate-900">{certOrder.orderNumber}</span>
                <span className="font-semibold text-slate-600">Standards:</span>
                <span className="font-mono text-slate-700">AS/NZS 5377:2013 · R2v3</span>
              </div>
            </div>
            <div className="space-y-1 sm:pt-8">
              <div className="grid grid-cols-2 gap-x-2">
                <span className="font-semibold text-slate-600">BOL #:</span>
                <span className="font-mono text-slate-900">{bolNumber}</span>
                <span className="font-semibold text-slate-600">PO #:</span>
                <span className="font-mono text-slate-900">{poNumber}</span>
                <span className="font-semibold text-slate-600">Certificate ID:</span>
                <span className="font-mono text-slate-900">
                  {certMode === 'destruction' ? 'COD' : 'COR'}-{certOrder.orderNumber}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-b border-slate-200 pb-5 text-xs">
            <div>
              <p className="font-semibold text-slate-500 uppercase text-[10px] tracking-wider">Generator</p>
              <p className="font-bold text-slate-900 text-sm mt-1">{certOrder.clientName}</p>
              <p className="text-slate-600 mt-0.5">Australia · {certOrder.serviceType}</p>
            </div>
            <div>
              <p className="font-semibold text-slate-500 uppercase text-[10px] tracking-wider">Processing Facility</p>
              <p className="font-bold text-slate-900 text-sm mt-1">{organization.companyName}</p>
              <p className="text-slate-600 mt-0.5">{certOrder.facilityLocation || organization.facilityAddress}</p>
            </div>
          </div>

          <div className="text-center py-1">
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {certMode === 'destruction'
                ? 'Certificate of Destruction'
                : 'Certificate of Recycling'}
            </h2>
          </div>

          {/* Summary of Material Received (kg) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
              <span>Summary of Material Received</span>
              <span className="font-mono">Unit Of Measure: kg</span>
            </div>

            {materialRows.length === 0 ? (
              <div className="p-6 border border-dashed border-slate-300 rounded text-center text-xs text-slate-500">
                No material lots recorded under order {certOrder.orderNumber} yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse border-y-2 border-slate-800 text-xs">
                <thead>
                  <tr className="border-b border-slate-400 text-[11px] font-bold text-slate-700">
                    <th className="py-2 pr-3">Controlled Commodity / SKU</th>
                    <th className="py-2 px-2 text-right">Count</th>
                    <th className="py-2 px-2 text-right">Unit Count</th>
                    <th className="py-2 px-2 text-right">Net (kg)</th>
                    <th className="py-2 px-2 text-right">Gross (kg)</th>
                    <th className="py-2 pl-2 text-right">Tare (kg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {materialRows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-slate-900">{r.commodity}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {r.group} · S/N {r.serialNumber}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">{r.count}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">{r.unitCount}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">{r.netKg.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">{r.grossKg.toFixed(2)}</td>
                      <td className="py-2 pl-2 text-right font-mono tabular-nums">{r.tareKg.toFixed(2)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-800 font-bold bg-slate-50">
                    <td className="py-2.5 pr-3 text-slate-900">Totals</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{totals.count}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{totals.unitCount}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{totals.netKg.toFixed(2)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{totals.grossKg.toFixed(2)}</td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums">{totals.tareKg.toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>

          {/* Authentic Statutory Attestation Copy */}
          <p className="text-xs text-slate-700 leading-relaxed">
            {certMode === 'destruction'
              ? `This is to certify that the materials received by ${organization.companyName} were recycled in accordance with the conditions of AS/NZS 5377:2013 Collection, storage, transport and treatment of end-of-life electrical and electronic equipment, and the products were impaired so they are not able to be used for their original purpose.`
              : `This is to certify that the materials received by ${organization.companyName} were recycled in accordance with the conditions of AS/NZS 5377:2013 Collection, storage, transport and treatment of end-of-life electrical and electronic equipment, and Responsible Recycling (R2v3) Standard.`}
          </p>

          <div className="pt-4 border-t border-slate-200 flex items-end justify-between text-xs">
            <div className="space-y-1">
              <p className="font-bold text-slate-900">Order summary</p>
              <p className="font-mono text-slate-700">
                Date of {certMode === 'destruction' ? 'Destruction' : 'Recycling'}:{' '}
                {new Date().toLocaleDateString('en-AU')}
              </p>
              <p className="font-mono text-[11px] text-slate-500">
                Verified Data-Bearing Units Passed: {passedAssets.length}
              </p>
            </div>
            <div className="text-left">
              <div className="font-serif italic text-xl text-slate-700 px-2 pb-1 border-b border-slate-800 w-52">
                Rachel Bennett
              </div>
              <p className="font-bold text-slate-900 mt-1">Rachel Bennett</p>
              <p className="text-[11px] text-slate-600">Customer Service Manager · {organization.companyName}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
