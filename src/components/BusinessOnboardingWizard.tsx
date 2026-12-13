import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Building2, ShieldCheck, Rocket } from 'lucide-react';
import {
  CERTIFICATIONS_LIST,
  CertificationType,
  CurrencyCode,
  WeightUnit,
} from '../types/erp';
import { createOrganization, seedAustraliaMultiWarehouseDemo } from '../lib/erpService';
import { RadicalTgLogo } from './RadicalTgLogo';
import { EwasteStewardshipArtwork } from './RadicalTgArtwork';

interface Props {
  uid: string;
  userEmail: string;
  onInitialized: () => Promise<void>;
}

export function BusinessOnboardingWizard({ uid, userEmail, onInitialized }: Props) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Business & Facility Profile
  const [companyName, setCompanyName] = useState('');
  const [workspaceCode, setWorkspaceCode] = useState('');
  const [facilityName, setFacilityName] = useState('');
  const [facilityAddress, setFacilityAddress] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('AUD');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  const [taxId, setTaxId] = useState('');
  const [taxRatePct, setTaxRatePct] = useState(10);

  // Step 2: Compliance & Financial Defaults
  const [certifications, setCertifications] = useState<CertificationType[]>([
    'AS/NZS 5377',
    'R2v3',
    'NTCRS',
    'NAID AAA',
    'ISO 14001',
    'ISO 27001',
  ]);
  const [orderPrefix, setOrderPrefix] = useState('SO');
  const [assetPrefix, setAssetPrefix] = useState('EZY');
  const [defaultRevSharePct, setDefaultRevSharePct] = useState(70);
  const [defaultLogisticsFee, setDefaultLogisticsFee] = useState(420);
  const [defaultProcessingFee, setDefaultProcessingFee] = useState(15);
  const [scrapRatePerUnit, setScrapRatePerUnit] = useState(0.55);

  // Step 3: Initialization Mode
  const [initMode, setInitMode] = useState<'blank' | 'sample'>('sample');

  const applyAustraliaDemoPreset = () => {
    setCompanyName('Ezy Recycling Pty Limited');
    setWorkspaceCode('EZY-AU');
    setFacilityName('NSW-WP1 · Wetherill Park Recycling Hub');
    setFacilityAddress('42 Cowpasture Road, Wetherill Park NSW 2164, Australia');
    setCurrency('AUD');
    setWeightUnit('kg');
    setTaxId('ABN 53 000 419 820');
    setTaxRatePct(10);
    setCertifications(['AS/NZS 5377', 'R2v3', 'NTCRS', 'NAID AAA', 'ISO 14001', 'ISO 27001']);
    setOrderPrefix('SO');
    setAssetPrefix('EZY');
    setDefaultRevSharePct(70);
    setDefaultLogisticsFee(420);
    setDefaultProcessingFee(15);
    setScrapRatePerUnit(0.55);
    setInitMode('sample');
  };

  const toggleCertification = (cert: CertificationType) => {
    setCertifications((prev) =>
      prev.includes(cert) ? prev.filter((c) => c !== cert) : [...prev, cert]
    );
  };

  const handleCompanyChange = (val: string) => {
    setCompanyName(val);
    if (!workspaceCode) {
      const slug = val
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 10);
      if (slug.length >= 2) {
        setWorkspaceCode(`${slug}-HQ`);
      }
    }
  };

  const canProceedStep1 =
    companyName.trim().length >= 2 &&
    facilityName.trim().length >= 2 &&
    workspaceCode.trim().length >= 2;

  const canProceedStep2 =
    orderPrefix.trim().length >= 2 &&
    assetPrefix.trim().length >= 2 &&
    defaultRevSharePct >= 0 &&
    defaultRevSharePct <= 100;

  const handleComplete = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const cleanOrderPrefix = orderPrefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'SO';
      const cleanAssetPrefix = assetPrefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'RTG';
      const cleanWorkspaceCode = workspaceCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20) || 'RTG-HQ';

      await createOrganization(uid, {
        companyName: companyName.trim(),
        workspaceCode: cleanWorkspaceCode,
        facilityName: facilityName.trim(),
        facilityAddress: facilityAddress.trim(),
        currency,
        weightUnit,
        certifications,
        orderPrefix: cleanOrderPrefix,
        assetPrefix: cleanAssetPrefix,
        defaultRevSharePct,
        defaultLogisticsFee,
        defaultProcessingFee,
        scrapRatePerUnit,
        taxId: taxId.trim(),
        taxRatePct,
        initialized: true,
        sampleSeeded: false,
      });

      if (initMode === 'sample') {
        await seedAustraliaMultiWarehouseDemo(uid, {
          facilityName: facilityName.trim(),
          orderPrefix: cleanOrderPrefix,
          assetPrefix: cleanAssetPrefix,
          defaultRevSharePct,
          defaultLogisticsFee,
        });
      }

      await onInitialized();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize workspace.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6FF] flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        <div className="whitespace-nowrap shrink-0">
          <RadicalTgLogo variant="light" size="sm" />
        </div>
        <div className="text-xs text-slate-500 truncate max-w-xs">
          Tenant Setup · {userEmail}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6 lg:p-10">
        <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-lg overflow-hidden">
          {/* Progress Header */}
          <div className="px-8 py-6 border-b border-slate-200 bg-slate-50/70">
            <p className="text-xs font-medium text-slate-500 mb-1">
              New Business Provisioning · Step {step} of 3
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Initialize your Radical TG workspace
            </h1>

            <div className="mt-5 grid grid-cols-3 gap-4">
              {[
                { num: 1, label: 'Business & Facility', icon: Building2 },
                { num: 2, label: 'Compliance & Billing', icon: ShieldCheck },
                { num: 3, label: 'Launch Environment', icon: Rocket },
              ].map((s) => {
                const active = step === s.num;
                const done = step > s.num;
                const Icon = s.icon;
                return (
                  <div
                    key={s.num}
                    className={`flex items-center gap-2.5 pb-2 border-b-2 transition-colors ${
                      active
                        ? 'border-[#4B3862] text-slate-900'
                        : done
                        ? 'border-emerald-600 text-emerald-700'
                        : 'border-slate-200 text-slate-400'
                    }`}
                  >
                    {done ? (
                      <Check className="w-4 h-4 shrink-0" />
                    ) : (
                      <Icon className="w-4 h-4 shrink-0" />
                    )}
                    <span className="text-xs font-semibold whitespace-nowrap truncate">
                      {s.num}. {s.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-8">
            {error && (
              <div className="mb-6 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            {/* Step 1: Business & Facility */}
            {step === 1 && (
              <div className="space-y-5">
                <div className="p-4 rounded-md bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Quick Setup: Ezy Recycling Pty Limited (Australian Multi-Warehouse Demo)
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Pre-fills Ezy Recycling Pty Limited (AUD, kg, 10% GST, AS/NZS 5377, NSW-WP1 / VIC-TRG / QLD-BRN / NSW-RTH, Oracle 6-Segment COA, and Controlled Item Catalog) with ±5–10% randomized transactions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={applyAustraliaDemoPreset}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#2A1F38] rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Fill AU Demo Profile
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Company Legal Name *
                    </label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => handleCompanyChange(e.target.value)}
                      placeholder="e.g., Ezy Recycling Pty Limited"
                      maxLength={120}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#4B3862]/20 focus:border-[#4B3862]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Workspace Code *
                    </label>
                    <input
                      type="text"
                      value={workspaceCode}
                      onChange={(e) =>
                        setWorkspaceCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                      }
                      placeholder="EZY-AU"
                      maxLength={20}
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#4B3862]/20 focus:border-[#4B3862]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Primary Processing Facility *
                    </label>
                    <input
                      type="text"
                      value={facilityName}
                      onChange={(e) => setFacilityName(e.target.value)}
                      placeholder="e.g., NSW-WP1 · Wetherill Park Recycling Hub"
                      maxLength={120}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#4B3862]/20 focus:border-[#4B3862]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Facility Street / City Address
                    </label>
                    <input
                      type="text"
                      value={facilityAddress}
                      onChange={(e) => setFacilityAddress(e.target.value)}
                      placeholder="e.g., 42 Cowpasture Road, Wetherill Park NSW 2164"
                      maxLength={200}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#4B3862]/20 focus:border-[#4B3862]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Operating Currency
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#4B3862]/20 focus:border-[#4B3862]"
                    >
                      <option value="AUD">AUD ($) — Australian Dollar</option>
                      <option value="USD">USD ($) — US Dollar</option>
                      <option value="CAD">CAD ($) — Canadian Dollar</option>
                      <option value="EUR">EUR (€) — Euro</option>
                      <option value="GBP">GBP (£) — British Pound</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Scale Weight Unit
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['kg', 'lbs'] as WeightUnit[]).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => setWeightUnit(unit)}
                          className={`px-2.5 py-2.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                            weightUnit === unit
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {unit === 'kg' ? 'kg' : 'lbs'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ABN / Tax ID
                    </label>
                    <input
                      type="text"
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                      placeholder="ABN 53 000 419 820"
                      maxLength={40}
                      className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Default Tax / GST (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step="0.5"
                      value={taxRatePct}
                      onChange={(e) => setTaxRatePct(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Compliance & Financial Defaults */}
            {step === 2 && (
              <div className="space-y-6">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    Active Facility Certifications (printed on Certificates of Data Destruction)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {CERTIFICATIONS_LIST.map((cert) => {
                      const selected = certifications.includes(cert);
                      return (
                        <button
                          key={cert}
                          type="button"
                          onClick={() => toggleCertification(cert)}
                          className={`flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <span>{cert}</span>
                          {selected && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Originating Sales Order Prefix
                    </label>
                    <input
                      type="text"
                      value={orderPrefix}
                      onChange={(e) =>
                        setOrderPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                      }
                      maxLength={8}
                      className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
                    />
                    <p className="mt-1 text-xs text-slate-500 font-mono">
                      Flow: {orderPrefix || 'SO'}-17800 → converts to IN- (Inbound) / OUT- (Outbound)
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Serialized Asset Tag Prefix
                    </label>
                    <input
                      type="text"
                      value={assetPrefix}
                      onChange={(e) =>
                        setAssetPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                      }
                      maxLength={8}
                      className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
                    />
                    <p className="mt-1 text-xs text-slate-500 font-mono">
                      Preview: {assetPrefix || 'RTG'}-0001
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Default Rev Share (%)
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Base Logistics ({currency})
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Audit Fee / Unit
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Scrap Rate / {weightUnit}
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
            )}

            {/* Step 3: Initialization Mode */}
            {step === 3 && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center bg-[#FAF6FF] border border-[#E4DEE8] rounded-lg p-4">
                  <div className="md:col-span-7">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#4B3862] mb-1">
                      Circular Economy Operations Ready
                    </p>
                    <p className="text-sm text-[#4A4256] leading-relaxed">
                      Choose how to initialize <span className="font-semibold text-[#2A1F38]">{companyName}</span>. You can always adjust settings or reload randomized demo records later from Organization Settings.
                    </p>
                  </div>
                  <div className="md:col-span-5">
                    <EwasteStewardshipArtwork />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setInitMode('blank')}
                    className={`text-left p-5 rounded-lg border transition-colors cursor-pointer ${
                      initMode === 'blank'
                        ? 'border-[#4B3862] bg-[#FAF6FF]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-display font-bold text-sm text-slate-900">
                        Clean Production Workspace
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          initMode === 'blank'
                            ? 'border-[#4B3862] bg-[#4B3862] text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {initMode === 'blank' && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Start with zero placeholder records. Ideal for onboarding your real enterprise clients, scheduling live pickups, and scanning physical serials immediately.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInitMode('sample')}
                    className={`text-left p-5 rounded-lg border transition-colors cursor-pointer ${
                      initMode === 'sample'
                        ? 'border-[#4B3862] bg-[#FAF6FF]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-display font-bold text-sm text-slate-900">
                        Australian Multi-Warehouse Demo Dataset
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          initMode === 'sample'
                            ? 'border-[#4B3862] bg-[#4B3862] text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {initMode === 'sample' && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Pre-populates 4 AU sites (NSW-WP1, VIC-TRG, QLD-BRN, NSW-RTH), 22-account Oracle 6-Segment COA, 14 Controlled Master Item SKUs, SO- → IN-/OUT- order lifecycle, Customer-Issued RCTI remittance reconciliation, and ±5–10% randomized client transactions.
                    </p>
                  </button>
                </div>

                {/* Provisioning Summary */}
                <div className="border-t border-slate-200 pt-5">
                  <h3 className="text-xs font-semibold text-slate-500 mb-3">
                    Workspace Configuration Summary
                  </h3>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <dt className="text-slate-500">Legal Entity</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">{companyName}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Primary Facility</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">{facilityName}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Units &amp; Currency</dt>
                      <dd className="font-mono font-medium text-slate-900 mt-0.5">
                        {currency} · {weightUnit}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Tag Prefixes</dt>
                      <dd className="font-mono font-medium text-slate-900 mt-0.5">
                        {orderPrefix} / {assetPrefix}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Default Rev Share</dt>
                      <dd className="font-mono font-medium text-slate-900 mt-0.5">
                        {defaultRevSharePct}% Client
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Certifications</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {certifications.length > 0 ? certifications.join(', ') : 'None selected'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}

            {/* Footer Controls */}
            <div className="mt-8 pt-6 border-t border-slate-200 flex items-center justify-between gap-4">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                  disabled={(step === 1 && !canProceedStep1) || (step === 2 && !canProceedStep2)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleComplete}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {submitting ? 'Provisioning Workspace...' : 'Initialize Workspace'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
