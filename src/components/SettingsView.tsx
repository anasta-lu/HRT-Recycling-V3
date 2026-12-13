import React, { useEffect, useState } from 'react';
import { Check, RefreshCw, Save } from 'lucide-react';
import {
  CERTIFICATIONS_LIST,
  CertificationType,
  CurrencyCode,
  Organization,
  WeightUnit,
} from '../types/erp';
import { resetAndSeedOracleEzyDemo, updateOrganization } from '../lib/erpService';

interface Props {
  uid: string;
  organization: Organization;
  onRefresh: () => Promise<void>;
}

export function SettingsView({ uid, organization, onRefresh }: Props) {
  const [companyName, setCompanyName] = useState(organization.companyName);
  const [workspaceCode, setWorkspaceCode] = useState(organization.workspaceCode);
  const [facilityName, setFacilityName] = useState(organization.facilityName);
  const [facilityAddress, setFacilityAddress] = useState(organization.facilityAddress);
  const [currency, setCurrency] = useState<CurrencyCode>(organization.currency);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(organization.weightUnit);
  const [certifications, setCertifications] = useState<CertificationType[]>(
    organization.certifications
  );
  const [orderPrefix, setOrderPrefix] = useState(organization.orderPrefix);
  const [assetPrefix, setAssetPrefix] = useState(organization.assetPrefix);
  const [defaultRevSharePct, setDefaultRevSharePct] = useState(organization.defaultRevSharePct);
  const [defaultLogisticsFee, setDefaultLogisticsFee] = useState(organization.defaultLogisticsFee);
  const [defaultProcessingFee, setDefaultProcessingFee] = useState(
    organization.defaultProcessingFee
  );
  const [scrapRatePerUnit, setScrapRatePerUnit] = useState(organization.scrapRatePerUnit);
  const [taxId, setTaxId] = useState(organization.taxId || '');
  const [taxRatePct, setTaxRatePct] = useState(organization.taxRatePct ?? 10);

  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setCompanyName(organization.companyName);
    setWorkspaceCode(organization.workspaceCode);
    setFacilityName(organization.facilityName);
    setFacilityAddress(organization.facilityAddress);
    setCurrency(organization.currency);
    setWeightUnit(organization.weightUnit);
    setCertifications(organization.certifications);
    setOrderPrefix(organization.orderPrefix);
    setAssetPrefix(organization.assetPrefix);
    setDefaultRevSharePct(organization.defaultRevSharePct);
    setDefaultLogisticsFee(organization.defaultLogisticsFee);
    setDefaultProcessingFee(organization.defaultProcessingFee);
    setScrapRatePerUnit(organization.scrapRatePerUnit);
    setTaxId(organization.taxId || '');
    setTaxRatePct(organization.taxRatePct ?? 10);
  }, [organization]);

  const toggleCertification = (cert: CertificationType) => {
    setCertifications((prev) =>
      prev.includes(cert) ? prev.filter((c) => c !== cert) : [...prev, cert]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await updateOrganization(uid, {
        companyName,
        workspaceCode,
        facilityName,
        facilityAddress,
        currency,
        weightUnit,
        certifications,
        orderPrefix,
        assetPrefix,
        defaultRevSharePct,
        defaultLogisticsFee,
        defaultProcessingFee,
        scrapRatePerUnit,
        taxId,
        taxRatePct,
      });
      await onRefresh();
      setNotice('Organization settings saved to cloud workspace.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetAndReloadDemo = async () => {
    setSeeding(true);
    setNotice(null);
    try {
      await resetAndSeedOracleEzyDemo(uid);
      await onRefresh();
      setNotice(
        'Workspace reset and reloaded with fresh ±5–10% randomized Ezy Recycling multi-warehouse data (NSW-WP1, VIC-TRG, QLD-BRN, NSW-RTH), Oracle 6-Segment COA, Controlled Item Catalog, SO- → IN-/OUT- orders, and Customer RCTI remittance queues.'
      );
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 tracking-tight">
          Organization &amp; Tenant Configuration
        </h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage business identity, facility locations, compliance certifications, and default billing parameters applied across certificates and settlements.
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {/* Identity Section */}
        <div className="p-6 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Business Identity &amp; Facility
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Company Legal Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Workspace Code
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={20}
                value={workspaceCode}
                onChange={(e) =>
                  setWorkspaceCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Primary Processing Facility
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={facilityName}
                onChange={(e) => setFacilityName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Facility Address
              </label>
              <input
                type="text"
                maxLength={200}
                value={facilityAddress}
                onChange={(e) => setFacilityAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="AUD">AUD ($)</option>
                <option value="USD">USD ($)</option>
                <option value="CAD">CAD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Weight Unit</label>
              <select
                value={weightUnit}
                onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="lbs">Pounds (lbs)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sales Order Prefix</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={8}
                value={orderPrefix}
                onChange={(e) =>
                  setOrderPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Asset Prefix</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={8}
                value={assetPrefix}
                onChange={(e) =>
                  setAssetPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ABN / Tax ID</label>
              <input
                type="text"
                maxLength={40}
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="ABN 53 000 419 820"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Tax (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                step="0.5"
                value={taxRatePct}
                onChange={(e) => setTaxRatePct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
          </div>
        </div>

        {/* Certifications */}
        <div className="p-6 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Compliance Certifications
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CERTIFICATIONS_LIST.map((cert) => {
              const active = certifications.includes(cert);
              return (
                <button
                  key={cert}
                  type="button"
                  onClick={() => toggleCertification(cert)}
                  className={`flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span>{cert}</span>
                  {active && <Check className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Financial Defaults */}
        <div className="p-6 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Default Contract &amp; Settlement Rates
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Client Rev Share (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={defaultRevSharePct}
                onChange={(e) => setDefaultRevSharePct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Logistics Base ({currency})
              </label>
              <input
                type="number"
                min={0}
                max={100000}
                value={defaultLogisticsFee}
                onChange={(e) => setDefaultLogisticsFee(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Processing Fee / Unit
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={defaultProcessingFee}
                onChange={(e) => setDefaultProcessingFee(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Scrap Commodity / {weightUnit}
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.05"
                value={scrapRatePerUnit}
                onChange={(e) => setScrapRatePerUnit(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
          </div>
        </div>

        {/* Save Bar */}
        <div className="px-6 py-4 bg-slate-50/70 flex items-center justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>

      {/* One-Click Randomized Ezy Recycling + Oracle Fusion Demo Reload */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900">
            Randomized (±5–10%) Ezy Recycling + Oracle Fusion Demo Reload
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-xl">
            Reset and reload this workspace anytime with fresh ±5–10% randomized Australian multi-warehouse records (NSW-WP1, VIC-TRG, QLD-BRN, NSW-RTH), 22-account Oracle 6-Segment COA, 14 Controlled Master Item SKUs, SO- → IN-/OUT- orders, AS/NZS 5377 certificates, Customer RCTI remittance reconciliation, and Oracle/NetSuite/Xero/MYOB handoff batches.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetAndReloadDemo}
          disabled={seeding}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2A1F38] rounded-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
          {seeding ? 'Reloading Randomized Demo...' : 'Reset & Reload Randomized Demo'}
        </button>
      </div>
    </div>
  );
}
