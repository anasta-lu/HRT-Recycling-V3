import React, { useEffect, useMemo, useState } from 'react';
import {
  ScanBarcode,
  CheckCircle2,
  Printer,
  Lock,
  Scale,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';
import {
  ASSET_GRADES,
  Asset,
  AssetGrade,
  buildOracleAccountString,
  Client,
  CONTROLLED_MASTER_ITEMS,
  CONTROLLED_MATERIAL_GROUPS,
  ControlledMaterialGroupCode,
  deriveOracleCostCenterFromWarehouse,
  formatMoney,
  formatWeight,
  getMasterItemsByGroup,
  getOrderDirection,
  Order,
  Organization,
  Warehouse,
  WIPE_METHODS,
  WipeMethod,
} from '../types/erp';
import { createAsset, updateOrder } from '../lib/erpService';
import {
  getClientContractProfile,
  getDockExceptionResolutions,
  parseAssetTareAndException,
  saveDockExceptionResolution,
  TARE_PACKAGING_PRESETS,
} from '../lib/workflowConfig';

interface Props {
  uid: string;
  organization: Organization;
  warehouses?: Warehouse[];
  clients?: Client[];
  orders: Order[];
  assets: Asset[];
  initialOrderId?: string | null;
  onRefresh: () => Promise<void>;
  onGoToOrders: () => void;
}

type DockExceptionFlag = 'None' | 'Unmanifested' | 'Damaged';

export function ReceivingAuditView({
  uid,
  organization,
  warehouses = [],
  clients = [],
  orders,
  assets,
  initialOrderId,
  onRefresh,
  onGoToOrders,
}: Props) {
  const activeOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.stage !== 'Settled' && getOrderDirection(o.orderNumber) !== 'Sales Order'
      ),
    [orders]
  );
  const [selectedOrderId, setSelectedOrderId] = useState(
    initialOrderId || activeOrders[0]?.id || ''
  );

  useEffect(() => {
    if (initialOrderId && activeOrders.some((o) => o.id === initialOrderId)) {
      setSelectedOrderId(initialOrderId);
    } else if (!selectedOrderId && activeOrders[0]) {
      setSelectedOrderId(activeOrders[0].id);
    }
  }, [initialOrderId, activeOrders, selectedOrderId]);

  const activeOrder = activeOrders.find((o) => o.id === selectedOrderId) || null;
  const activeClient = useMemo(
    () => (activeOrder ? clients.find((c) => c.id === activeOrder.clientId) || null : null),
    [activeOrder, clients]
  );
  const activeContract = useMemo(
    () => (activeClient ? getClientContractProfile(uid, activeClient) : null),
    [uid, activeClient]
  );

  // Controlled Item Catalog state (Staff cannot enter unconfigured materials)
  const [groupCode, setGroupCode] = useState<ControlledMaterialGroupCode>('GRP-NTCRS');
  const groupItems = useMemo(() => getMasterItemsByGroup(groupCode), [groupCode]);
  const [selectedSku, setSelectedSku] = useState<string>(CONTROLLED_MASTER_ITEMS[0].skuCode);

  const selectedMasterItem = useMemo(
    () =>
      CONTROLLED_MASTER_ITEMS.find((i) => i.skuCode === selectedSku) ||
      groupItems[0] ||
      CONTROLLED_MASTER_ITEMS[0],
    [selectedSku, groupItems]
  );

  const [assetTag, setAssetTag] = useState(
    `${organization.assetPrefix}-${String(8801 + assets.length).padStart(4, '0')}`
  );
  const [serialNumber, setSerialNumber] = useState('');
  const [itadBrandModel, setItadBrandModel] = useState('');
  const [specs, setSpecs] = useState('');
  const [grade, setGrade] = useState<AssetGrade>(selectedMasterItem.defaultGrade);

  // Stage 3: Gross - Tare = Net Weighbridge Scale State (in kg)
  const [packagingPresetId, setPackagingPresetId] = useState<string>('resource-bin');
  const [grossWeightKg, setGrossWeightKg] = useState<number>(
    selectedMasterItem.defaultWeightKg + 24
  );
  const [tareWeightKg, setTareWeightKg] = useState<number>(24);
  const netWeightKg = useMemo(
    () => Math.max(0, Math.round((grossWeightKg - tareWeightKg) * 100) / 100),
    [grossWeightKg, tareWeightKg]
  );

  // Dock Manifest Exception Flag
  const [exceptionFlag, setExceptionFlag] = useState<DockExceptionFlag>('None');
  const [exceptionResolutionVersion, setExceptionResolutionVersion] = useState(0);
  const [resolutionNote, setResolutionNote] = useState('');

  const [warehouseCode, setWarehouseCode] = useState(warehouses[0]?.code || 'NSW-WP1');
  const [binLocation, setBinLocation] = useState('WP1-RCV-01');
  const [wipeMethod, setWipeMethod] = useState<WipeMethod>(selectedMasterItem.defaultWipeMethod);
  const [estimatedValue, setEstimatedValue] = useState<number>(
    Math.round(selectedMasterItem.defaultRateAud * selectedMasterItem.defaultWeightKg * 100) / 100
  );

  const [submitting, setSubmitting] = useState(false);
  const [lastScanned, setLastScanned] = useState<{
    assetTag: string;
    serialNumber: string;
    skuCode: string;
    label: string;
    binLocation: string;
    orderNumber: string;
    oracleString: string;
    grossKg: number;
    tareKg: number;
    netKg: number;
  } | null>(null);

  const contractedSkuRate = useMemo(() => {
    if (activeContract && selectedMasterItem.skuCode in activeContract.skuRates) {
      return activeContract.skuRates[selectedMasterItem.skuCode];
    }
    return selectedMasterItem.defaultRateAud;
  }, [activeContract, selectedMasterItem]);

  // Auto-recompute valuation from contracted rate + net weight whenever netWeightKg or SKU changes
  const computeValuation = (item: typeof selectedMasterItem, netKg: number, rate: number) => {
    const absRate = Math.abs(rate);
    if (item.uom === 'Units') return Math.round(absRate * 100) / 100;
    if (item.uom === 'Tonnes') return Math.round((netKg / 1000) * absRate * 100) / 100;
    return Math.round(netKg * absRate * 100) / 100;
  };

  const handlePackagingPresetChange = (presetId: string) => {
    setPackagingPresetId(presetId);
    const preset = TARE_PACKAGING_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setTareWeightKg(preset.tareKg);
      const nextNet = Math.max(0, Math.round((grossWeightKg - preset.tareKg) * 100) / 100);
      setEstimatedValue(computeValuation(selectedMasterItem, nextNet, contractedSkuRate));
    }
  };

  const handleGrossChange = (nextGross: number) => {
    setGrossWeightKg(nextGross);
    const nextNet = Math.max(0, Math.round((nextGross - tareWeightKg) * 100) / 100);
    setEstimatedValue(computeValuation(selectedMasterItem, nextNet, contractedSkuRate));
  };

  const handleTareChange = (nextTare: number) => {
    setTareWeightKg(nextTare);
    const nextNet = Math.max(0, Math.round((grossWeightKg - nextTare) * 100) / 100);
    setEstimatedValue(computeValuation(selectedMasterItem, nextNet, contractedSkuRate));
  };

  const handleGroupChange = (nextGroup: ControlledMaterialGroupCode) => {
    setGroupCode(nextGroup);
    const items = getMasterItemsByGroup(nextGroup);
    const first = items[0];
    if (first) {
      applyMasterItemDefaults(first.skuCode);
    }
  };

  const applyMasterItemDefaults = (skuCode: string) => {
    setSelectedSku(skuCode);
    const item = CONTROLLED_MASTER_ITEMS.find((i) => i.skuCode === skuCode);
    if (!item) return;
    setGrade(item.defaultGrade);
    setWipeMethod(item.defaultWipeMethod);

    const nextTare = item.groupCode === 'GRP-ITAD' ? 0 : item.groupCode === 'GRP-HAZMAT' ? 14 : 24;
    const nextPreset =
      item.groupCode === 'GRP-ITAD'
        ? 'loose'
        : item.groupCode === 'GRP-HAZMAT'
        ? 'battery-drum'
        : 'resource-bin';
    setPackagingPresetId(nextPreset);
    setTareWeightKg(nextTare);
    setGrossWeightKg(Math.round((item.defaultWeightKg + nextTare) * 10) / 10);

    const rate =
      activeContract && item.skuCode in activeContract.skuRates
        ? activeContract.skuRates[item.skuCode]
        : item.defaultRateAud;
    setEstimatedValue(computeValuation(item, item.defaultWeightKg, rate));

    if (!item.allowSerialOverride) {
      setItadBrandModel('');
    }
  };

  const derivedCostCenter = useMemo(
    () => deriveOracleCostCenterFromWarehouse(warehouseCode),
    [warehouseCode]
  );

  const previewOracleString = useMemo(
    () =>
      buildOracleAccountString({
        entity: '101',
        costCenterLabel: derivedCostCenter,
        naturalAccountLabel: selectedMasterItem.glNaturalAccount,
        streamLabel: selectedMasterItem.glRevenueStream,
      }),
    [derivedCostCenter, selectedMasterItem]
  );

  const orderAssets = useMemo(
    () => assets.filter((a) => a.orderId === selectedOrderId),
    [assets, selectedOrderId]
  );

  // Stage 3: Live Manifest Reconciliation & Exception Queue for selected order
  const dockExceptions = useMemo(() => {
    if (!activeOrder) return null;
    const received = Math.max(activeOrder.receivedUnitCount, orderAssets.length);
    const expected = activeOrder.expectedUnitCount;
    const variance = received - expected;
    const unmanifested = orderAssets.filter(
      (a) => parseAssetTareAndException(a).exceptionType === 'Unmanifested'
    );
    const damagedOrQuarantine = orderAssets.filter(
      (a) =>
        a.disposition === 'Quarantine' ||
        parseAssetTareAndException(a).exceptionType === 'Damaged'
    );
    const failedWipes = orderAssets.filter((a) => a.wipeStatus === 'Failed');
    const resolutions = getDockExceptionResolutions(uid);
    const resolution = resolutions[activeOrder.id] || null;
    const totalNetKg =
      Math.round(
        orderAssets.reduce((s, a) => s + parseAssetTareAndException(a).netKg, 0) * 10
      ) / 10;

    return {
      expected,
      received,
      variance,
      shortageCount: Math.max(0, expected - received),
      overageCount: Math.max(0, received - expected),
      unmanifested,
      damagedOrQuarantine,
      failedWipes,
      resolution,
      totalNetKg,
      hasOpenExceptions:
        (expected !== received ||
          unmanifested.length > 0 ||
          damagedOrQuarantine.length > 0 ||
          failedWipes.length > 0) &&
        !resolution,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrder, orderAssets, uid, exceptionResolutionVersion]);

  const handleResolveExceptions = () => {
    if (!activeOrder) return;
    saveDockExceptionResolution(uid, {
      orderId: activeOrder.id,
      resolvedAtIso: new Date().toISOString(),
      resolvedBy: 'Dock Supervisor',
      resolutionNote:
        resolutionNote.trim() ||
        'Variance verified against signed driver POD & weighbridge ticket.',
    });
    setResolutionNote('');
    setExceptionResolutionVersion((v) => v + 1);
  };

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder || !serialNumber.trim()) return;
    setSubmitting(true);
    try {
      // Store NET weight in weightLbs (Firestore canonical field) while preserving Gross/Tare/Net in specs
      const weightLbs = Math.round(netWeightKg * 2.20462 * 100) / 100;

      const disposition =
        exceptionFlag === 'Damaged' || selectedMasterItem.groupCode === 'GRP-HAZMAT'
          ? 'Quarantine'
          : grade === 'Scrap / Harvest'
          ? 'Downstream Recycle'
          : 'In Stock';

      const wipeStatus = wipeMethod === 'Not Applicable' ? 'Not Required' : 'Pending';

      const lockedManufacturer = `${selectedMasterItem.groupCode} · ${selectedMasterItem.groupName}`;
      const lockedModel =
        selectedMasterItem.allowSerialOverride && itadBrandModel.trim()
          ? `[${selectedMasterItem.skuCode}] ${itadBrandModel.trim()}`
          : `[${selectedMasterItem.skuCode}] ${selectedMasterItem.itemName}`;

      const presetLabel =
        TARE_PACKAGING_PRESETS.find((p) => p.id === packagingPresetId)?.label.split('(')[0].trim() ||
        'Bin';

      const exTag =
        exceptionFlag === 'Unmanifested'
          ? '[EX-UNMAN]'
          : exceptionFlag === 'Damaged'
          ? '[EX-DMG]'
          : '';

      const governedSpecs = [
        exTag,
        `G:${grossWeightKg} T:${tareWeightKg} N:${netWeightKg}kg`,
        `Pkg:${presetLabel}`,
        `GL ${previewOracleString}`,
        specs.trim(),
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 158);

      await createAsset(uid, {
        orderId: activeOrder.id,
        orderNumber: activeOrder.orderNumber,
        clientId: activeOrder.clientId,
        clientName: activeOrder.clientName,
        assetTag,
        serialNumber: serialNumber.trim(),
        category: selectedMasterItem.assetCategory,
        manufacturer: lockedManufacturer,
        model: lockedModel,
        specs: governedSpecs,
        grade,
        weightLbs,
        warehouseCode: warehouseCode || warehouses[0]?.code || 'NSW-WP1',
        binLocation: binLocation.trim() || 'RCV-01',
        disposition,
        wipeMethod,
        wipeTool:
          wipeStatus === 'Not Required'
            ? ''
            : wipeMethod === 'Physical Shredding'
            ? 'Plant Shredder Line'
            : 'Blancco Drive Eraser',
        wipeStatus,
        certificateId: '',
        estimatedValue,
        soldPrice: 0,
        salesChannel: '',
      });

      await updateOrder(activeOrder.id, {
        receivedUnitCount: activeOrder.receivedUnitCount + 1,
        totalWeightLbs: Math.round((activeOrder.totalWeightLbs + weightLbs) * 100) / 100,
        stage:
          activeOrder.stage === 'Scheduled' || activeOrder.stage === 'In Transit'
            ? 'Receiving'
            : activeOrder.stage,
      });

      setLastScanned({
        assetTag,
        serialNumber: serialNumber.trim(),
        skuCode: selectedMasterItem.skuCode,
        label: lockedModel,
        binLocation,
        orderNumber: activeOrder.orderNumber,
        oracleString: previewOracleString,
        grossKg: grossWeightKg,
        tareKg: tareWeightKg,
        netKg: netWeightKg,
      });

      await onRefresh();

      setAssetTag(
        `${organization.assetPrefix}-${String(8802 + assets.length).padStart(4, '0')}`
      );
      setSerialNumber('');
      setSpecs('');
      setExceptionFlag('None');
    } finally {
      setSubmitting(false);
    }
  };

  if (activeOrders.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-2xl">
        <ScanBarcode className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h3 className="font-display text-base font-bold text-slate-900">
          No open operational IN- / OUT- orders available for dock receiving
        </h3>
        <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto">
          Convert a commercial Sales Order (SO-) into an Inbound (IN-) or Outbound (OUT-) order before scanning controlled material lots on the dock.
        </p>
        <button
          type="button"
          onClick={onGoToOrders}
          className="mt-5 px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] cursor-pointer"
        >
          Go to Sales, IN &amp; OUT Orders
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Stage 3 Controlled Catalog + Gross/Tare/Net Weighbridge Workbench */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/70">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Stage 3 · Dock Receiving, Weighbridge Tare &amp; Exception Intake
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Gross − Bin Tare = Net kg automatically binds to Controlled Material SKUs and client contracted rate cards.
            </p>
          </div>
          {activeOrder && (
            <div className="text-right font-mono tabular-nums text-xs shrink-0">
              <div className="font-semibold text-slate-900">
                {activeOrder.receivedUnitCount} / {activeOrder.expectedUnitCount} units
              </div>
              <div className="text-[11px] text-slate-500">
                Net {formatWeight(activeOrder.totalWeightLbs, organization.weightUnit)}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleScanSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Active Operational Order (IN- / OUT-) *
              </label>
              <select
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
              >
                {activeOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} — {o.clientName} ({o.receivedUnitCount}/{o.expectedUnitCount} rec)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Receiving Warehouse *
              </label>
              {warehouses.length > 0 ? (
                <select
                  value={warehouseCode}
                  onChange={(e) => setWarehouseCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.code}>
                      {wh.code} · {wh.city}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={warehouseCode}
                  onChange={(e) => setWarehouseCode(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              )}
            </div>
          </div>

          {/* Strictly Controlled Material Group & Master Item Selection */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                <Lock className="w-3.5 h-3.5 text-[#4B3862]" />
                Controlled Master Item &amp; Client Rate Card
              </span>
              <span className="text-[11px] font-mono text-[#4B3862] font-semibold">
                Contract Rate:{' '}
                {contractedSkuRate < 0
                  ? `${formatMoney(contractedSkuRate, organization.currency)}/${selectedMasterItem.uom} (Fee)`
                  : `${formatMoney(contractedSkuRate, organization.currency)}/${selectedMasterItem.uom}`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  1. Material Group *
                </label>
                <select
                  value={groupCode}
                  onChange={(e) =>
                    handleGroupChange(e.target.value as ControlledMaterialGroupCode)
                  }
                  className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
                >
                  {CONTROLLED_MATERIAL_GROUPS.map((grp) => (
                    <option key={grp.code} value={grp.code}>
                      {grp.code} · {grp.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2. Controlled Master Item (SKU) *
                </label>
                <select
                  value={selectedMasterItem.skuCode}
                  onChange={(e) => applyMasterItemDefaults(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
                >
                  {groupItems.map((item) => (
                    <option key={item.skuCode} value={item.skuCode}>
                      {item.skuCode} — {item.itemName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div>
                <span className="text-slate-500">Oracle 6-Segment COA:</span>{' '}
                <span className="font-mono font-bold text-slate-900">{previewOracleString}</span>
              </div>
              <div className="truncate">
                <span className="text-slate-500">Active Rate Card:</span>{' '}
                <span className="font-medium text-slate-800">
                  {activeContract?.rateCardName || 'Standard Controlled Catalog'}
                </span>
              </div>
            </div>
          </div>

          {/* Weighbridge Gross / Container Tare / Net Weight Scale Block */}
          <div className="p-4 bg-[#FAF6FF] border border-[#E4DEE8] rounded-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2A1F38]">
                <Scale className="w-3.5 h-3.5 text-[#4B3862]" />
                Weighbridge &amp; Container Tare Capture (Gross − Tare = Net kg)
              </span>
              <span className="font-mono tabular-nums text-xs font-bold text-[#4B3862]">
                Net: {netWeightKg.toFixed(2)} kg
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Packaging / Bin Tare Preset
                </label>
                <select
                  value={packagingPresetId}
                  onChange={(e) => handlePackagingPresetChange(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {TARE_PACKAGING_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.tareKg} kg)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Gross (kg) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={grossWeightKg}
                  onChange={(e) => handleGrossChange(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tare (kg) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={tareWeightKg}
                  onChange={(e) => handleTareChange(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Internal Asset / Lot Tag *
              </label>
              <input
                type="text"
                required
                value={assetTag}
                onChange={(e) =>
                  setAssetTag(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                }
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#4B3862]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Serial # / Weighbridge Lot Ticket *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Scan barcode S/N or weighbridge docket..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#4B3862]/20 focus:border-[#4B3862]"
              />
            </div>
          </div>

          {selectedMasterItem.allowSerialOverride && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ITAD Hardware Make &amp; Model (Allowed only for GRP-ITAD)
              </label>
              <input
                type="text"
                value={itadBrandModel}
                onChange={(e) => setItadBrandModel(e.target.value)}
                placeholder="e.g., Dell Latitude 7440, Lenovo ThinkPad X1, HPE DL380..."
                maxLength={80}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Audit Grade</label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value as AssetGrade)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
              >
                {ASSET_GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Manifest Exception
              </label>
              <select
                value={exceptionFlag}
                onChange={(e) => setExceptionFlag(e.target.value as DockExceptionFlag)}
                className={`w-full px-2.5 py-2 text-xs bg-white border rounded-md ${
                  exceptionFlag !== 'None'
                    ? 'border-amber-400 text-amber-900 font-semibold'
                    : 'border-slate-300 text-slate-700'
                }`}
              >
                <option value="None">Matched Manifest</option>
                <option value="Unmanifested">Unmanifested / Overage</option>
                <option value="Damaged">Damaged / Quarantine</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bin Location *
              </label>
              <input
                type="text"
                required
                value={binLocation}
                onChange={(e) => setBinLocation(e.target.value.toUpperCase())}
                placeholder="WP1-RCV-01"
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Valuation ({organization.currency})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Required Sanitization / Destruction Method
              </label>
              <select
                value={wipeMethod}
                onChange={(e) => setWipeMethod(e.target.value as WipeMethod)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
              >
                {WIPE_METHODS.map((wm) => (
                  <option key={wm} value={wm}>
                    {wm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dock Condition / Hardware Notes
              </label>
              <input
                type="text"
                value={specs}
                onChange={(e) => setSpecs(e.target.value)}
                placeholder="Optional note (e.g. cracked screen, sealed bin)..."
                maxLength={50}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-4">
            <span className="text-[11px] text-slate-500">
              Net {netWeightKg.toFixed(1)} kg · SKU {selectedMasterItem.skuCode} ·{' '}
              {exceptionFlag === 'None' ? 'Standard Receipt' : `Flagged: ${exceptionFlag}`}
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ScanBarcode className="w-4 h-4" />
              {submitting ? 'Committing...' : 'Log Controlled Receipt'}
            </button>
          </div>
        </form>
      </div>

      {/* Right: Manifest Exception Queue + Thermal Tag Preview + Lot Log */}
      <div className="lg:col-span-5 space-y-5">
        {/* Manifest Reconciliation & Exception Queue */}
        {dockExceptions && activeOrder && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                {dockExceptions.hasOpenExceptions ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                )}
                <h4 className="font-display text-xs font-bold text-slate-900">
                  Manifest Reconciliation &amp; Exception Queue
                </h4>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                {activeOrder.orderNumber}
              </span>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 border border-slate-200 rounded p-2.5">
                <div>
                  <div className="text-[10px] text-slate-500">Expected</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900">
                    {dockExceptions.expected}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Received</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900">
                    {dockExceptions.received}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Variance</div>
                  <div
                    className={`font-mono tabular-nums font-bold ${
                      dockExceptions.variance === 0
                        ? 'text-emerald-700'
                        : dockExceptions.variance < 0
                        ? 'text-red-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {dockExceptions.variance > 0
                      ? `+${dockExceptions.variance} Overage`
                      : dockExceptions.variance < 0
                      ? `${dockExceptions.variance} Shortage`
                      : 'Matched'}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-600">Dock Shortages (Expected &gt; Received)</span>
                  <span
                    className={`font-mono font-semibold ${
                      dockExceptions.shortageCount > 0 ? 'text-red-700' : 'text-slate-500'
                    }`}
                  >
                    {dockExceptions.shortageCount} units
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Unmanifested / Extra Units Flagged</span>
                  <span
                    className={`font-mono font-semibold ${
                      dockExceptions.unmanifested.length > 0 ? 'text-amber-700' : 'text-slate-500'
                    }`}
                  >
                    {dockExceptions.unmanifested.length} units
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Damaged / Hazmat Quarantine</span>
                  <span
                    className={`font-mono font-semibold ${
                      dockExceptions.damagedOrQuarantine.length > 0
                        ? 'text-amber-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {dockExceptions.damagedOrQuarantine.length} units
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Failed Data Wipes (Re-Audit Hold)</span>
                  <span
                    className={`font-mono font-semibold ${
                      dockExceptions.failedWipes.length > 0 ? 'text-red-700' : 'text-slate-500'
                    }`}
                  >
                    {dockExceptions.failedWipes.length} units
                  </span>
                </div>
              </div>

              {dockExceptions.resolution ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded p-2.5 text-[11px] text-emerald-900">
                  <div className="font-semibold">
                    Exception Acknowledged ({dockExceptions.resolution.resolvedBy})
                  </div>
                  <div className="text-emerald-800 mt-0.5">
                    {dockExceptions.resolution.resolutionNote}
                  </div>
                </div>
              ) : dockExceptions.hasOpenExceptions ? (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-start gap-1.5 text-[11px] text-amber-900">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Open dock discrepancies will flag Step 5 of Client Settlement until reconciled.
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                      placeholder="Supervisor note (e.g., POD confirmed 2 short)..."
                      className="flex-1 px-2.5 py-1.5 text-[11px] border border-slate-300 rounded"
                    />
                    <button
                      type="button"
                      onClick={handleResolveExceptions}
                      className="px-3 py-1.5 text-[11px] font-semibold text-white bg-[#4B3862] rounded hover:bg-[#3A2A4F] cursor-pointer whitespace-nowrap"
                    >
                      Sign Off
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-emerald-700 font-medium">
                  Dock receipt count and manifest exceptions are 100% clear for downstream processing.
                </div>
              )}
            </div>
          </div>
        )}

        {lastScanned && (
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Committed · Weighbridge Tag Preview
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Tag
              </button>
            </div>
            <div className="border border-slate-900 rounded p-4 font-mono bg-white">
              <div className="flex items-center justify-between text-[11px] border-b border-slate-900 pb-1.5 mb-2">
                <span className="font-bold">{organization.workspaceCode}</span>
                <span>{lastScanned.orderNumber}</span>
              </div>
              <div className="text-lg font-bold tracking-wider text-slate-900">
                {lastScanned.assetTag}
              </div>
              <div className="text-xs text-slate-700 mt-0.5">
                S/N: {lastScanned.serialNumber} · SKU: {lastScanned.skuCode}
              </div>
              <div className="text-[11px] font-semibold text-slate-900 mt-1">
                Gross {lastScanned.grossKg}kg − Tare {lastScanned.tareKg}kg = Net{' '}
                {lastScanned.netKg}kg
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                COA: {lastScanned.oracleString}
              </div>
              <div className="mt-2.5 h-8 bg-[repeating-linear-gradient(90deg,#2A1F38_0px,#2A1F38_2px,#fff_2px,#fff_4px,#2A1F38_4px,#2A1F38_5px,#fff_5px,#fff_8px)]" />
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-700">
                <span className="truncate max-w-[65%]">{lastScanned.label}</span>
                <span className="font-bold">BIN: {lastScanned.binLocation}</span>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h4 className="font-display text-xs font-bold text-slate-900">
              Lot Receiving Log ({orderAssets.length})
            </h4>
            <span className="font-mono text-[11px] text-slate-500">
              {dockExceptions ? `${dockExceptions.totalNetKg.toFixed(1)} kg Net` : ''}
            </span>
          </div>

          {orderAssets.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No controlled items booked into {activeOrder?.orderNumber} yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[360px] overflow-y-auto">
              {orderAssets.map((a) => {
                const parsed = parseAssetTareAndException(a);
                return (
                  <div
                    key={a.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 truncate">
                        {a.assetTag} <span className="text-slate-400">·</span>{' '}
                        <span className="font-sans">{a.model}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                        {parsed.grossKg !== null
                          ? `G:${parsed.grossKg} T:${parsed.tareKg} N:${parsed.netKg}kg`
                          : `Net ${parsed.netKg}kg`}{' '}
                        · {a.binLocation}
                        {parsed.exceptionType ? ` · [${parsed.exceptionType}]` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-slate-800 shrink-0">
                      {formatMoney(a.estimatedValue, organization.currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
