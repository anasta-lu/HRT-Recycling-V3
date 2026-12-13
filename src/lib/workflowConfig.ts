import {
  Asset,
  AssetGrade,
  Client,
  CONTROLLED_MASTER_ITEMS,
  ControlledMaterialGroupCode,
  Order,
  Vendor,
} from '../types/erp';

// ============================================================================
// 1. CONTRACTS, RATE CARDS & SLA ENGINE (Stage 1 -> Flows to Orders, Dock, Settlements)
// ============================================================================

export type CommercialModel =
  | 'Revenue Share'
  | 'Fee-for-Service'
  | 'Outright Purchase'
  | 'Hybrid';

export interface ClientContractProfile {
  clientId: string;
  commercialModel: CommercialModel;
  rateCardName: string;
  revSharePct: number;
  logisticsFlatFee: number;
  processingFeePerLot: number;
  erasureFeePerUnit: number;
  slaAuditDays: number;
  slaCodDays: number;
  slaSettlementDays: number;
  gradeDevaluationPct: Record<AssetGrade, number>;
  /** Locked per-SKU unit/kg rate overrides (AUD). Negative = recycling fee charged to client. */
  skuRates: Record<string, number>;
  updatedAtIso: string;
}

export interface OrderSlaSnapshot {
  elapsedDays: number;
  auditTargetDays: number;
  codTargetDays: number;
  settlementTargetDays: number;
  activeMilestone: 'Audit' | 'COD' | 'Settlement' | 'Completed';
  daysRemaining: number;
  status: 'On Track' | 'Due Soon' | 'Breached' | 'Completed';
}

export interface ParsedTareWeights {
  grossKg: number | null;
  tareKg: number | null;
  netKg: number;
  packaging: string | null;
  exceptionType: 'Unmanifested' | 'Damaged' | 'Shortage' | null;
}

export interface MassBalanceFraction {
  id: string;
  skuCode: string;
  materialName: string;
  groupCode: ControlledMaterialGroupCode;
  outputWeightKg: number;
  outboundOrderNumber: string;
  downstreamVendorName: string;
  weighbridgeDocket: string;
}

export interface MassBalanceBatch {
  orderId: string;
  orderNumber: string;
  inboundNetKg: number;
  processedDate: string;
  fractions: MassBalanceFraction[];
  notes: string;
}

export interface DownstreamCertRecord {
  vendorId: string;
  vendorName: string;
  r2v3CertNumber: string;
  asNzs5377Cert: string;
  iso14001Cert: string;
  epaLicenseNumber: string;
  certExpiryDate: string;
  permittedGroups: ControlledMaterialGroupCode[];
  auditStatus: 'Approved' | 'Expiring Soon' | 'Audit Required';
  lastAuditDate: string;
}

export interface DockExceptionResolution {
  orderId: string;
  resolvedAtIso: string;
  resolvedBy: string;
  resolutionNote: string;
}

export const TARE_PACKAGING_PRESETS = [
  { id: 'resource-bin', label: 'Resource Bin (Standard Cage)', tareKg: 24 },
  { id: 'euro-pallet', label: 'Timber Pallet + Shrinkwrap', tareKg: 22 },
  { id: 'gaylord-box', label: 'Gaylord Cardboard Box + Pallet', tareKg: 28 },
  { id: 'steel-stillage', label: 'Heavy Steel Stillage Cage', tareKg: 45 },
  { id: 'battery-drum', label: 'UN-Rated Hazmat Battery Drum', tareKg: 14 },
  { id: 'loose', label: 'Loose / Individual Unit (No Tare)', tareKg: 0 },
] as const;

const STORAGE_PREFIX = 'radical_tg_workflow_v1';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}:${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}:${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted iframe sessions
  }
}

export function buildDefaultContractProfile(client: Client): ClientContractProfile {
  const isFee = client.contractType === 'Fee-for-Service';
  const isHybrid = client.contractType === 'Hybrid ITAD';
  const commercialModel: CommercialModel = isFee
    ? 'Fee-for-Service'
    : isHybrid
    ? 'Hybrid'
    : 'Revenue Share';

  const skuRates: Record<string, number> = {};
  CONTROLLED_MASTER_ITEMS.forEach((item) => {
    if (
      isFee &&
      (item.groupCode === 'GRP-NTCRS' ||
        item.groupCode === 'GRP-NON-NTCRS' ||
        item.groupCode === 'GRP-HAZMAT')
    ) {
      skuRates[item.skuCode] = -Math.abs(item.defaultRateAud);
    } else {
      skuRates[item.skuCode] = item.defaultRateAud;
    }
  });

  return {
    clientId: client.id,
    commercialModel,
    rateCardName: isFee
      ? 'AU NTCRS & Recycling Fee Schedule FY26'
      : isHybrid
      ? 'Hybrid ITAD & Commodity Recovery FY26'
      : 'Enterprise ITAD Revenue-Share Schedule FY26',
    revSharePct: client.defaultRevSharePct,
    logisticsFlatFee: isFee ? 260 : 420,
    processingFeePerLot: isFee ? 120 : 180,
    erasureFeePerUnit: 15,
    slaAuditDays: client.contractType === 'Enterprise SLA' ? 2 : 3,
    slaCodDays: client.contractType === 'Enterprise SLA' ? 5 : 7,
    slaSettlementDays: client.contractType === 'Enterprise SLA' ? 10 : 15,
    gradeDevaluationPct: {
      'Grade A': 0,
      'Grade B': 20,
      'Grade C': 45,
      'Scrap / Harvest': 85,
    },
    skuRates,
    updatedAtIso: new Date().toISOString(),
  };
}

export function getClientContractProfile(ownerId: string, client: Client): ClientContractProfile {
  const map = readStorage<Record<string, ClientContractProfile>>(`contracts:${ownerId}`, {});
  const saved = map[client.id];
  const defaults = buildDefaultContractProfile(client);
  if (saved) {
    return {
      ...defaults,
      ...saved,
      gradeDevaluationPct: {
        'Grade A': saved.gradeDevaluationPct?.['Grade A'] ?? defaults.gradeDevaluationPct['Grade A'],
        'Grade B': saved.gradeDevaluationPct?.['Grade B'] ?? defaults.gradeDevaluationPct['Grade B'],
        'Grade C': saved.gradeDevaluationPct?.['Grade C'] ?? defaults.gradeDevaluationPct['Grade C'],
        'Scrap / Harvest':
          saved.gradeDevaluationPct?.['Scrap / Harvest'] ??
          defaults.gradeDevaluationPct['Scrap / Harvest'],
      },
      skuRates: {
        ...defaults.skuRates,
        ...(saved.skuRates || {}),
      },
    };
  }
  return defaults;
}

export function saveClientContractProfile(
  ownerId: string,
  profile: ClientContractProfile
): void {
  const map = readStorage<Record<string, ClientContractProfile>>(`contracts:${ownerId}`, {});
  map[profile.clientId] = { ...profile, updatedAtIso: new Date().toISOString() };
  writeStorage(`contracts:${ownerId}`, map);
}

export function extractSlaTargetsFromNotes(
  slaNotes: string,
  fallback?: ClientContractProfile
): { auditDays: number; codDays: number; settlementDays: number } {
  const match = (slaNotes || '').match(/\[SLA:\s*Audit\s*(\d+)d\s*\|\s*COD\s*(\d+)d\s*\|\s*Stl\s*(\d+)d\]/i);
  if (match) {
    return {
      auditDays: Number(match[1]) || 3,
      codDays: Number(match[2]) || 7,
      settlementDays: Number(match[3]) || 15,
    };
  }
  return {
    auditDays: fallback?.slaAuditDays ?? 3,
    codDays: fallback?.slaCodDays ?? 7,
    settlementDays: fallback?.slaSettlementDays ?? 15,
  };
}

export function computeOrderSlaStatus(
  order: Order,
  profile?: ClientContractProfile
): OrderSlaSnapshot {
  const targets = extractSlaTargetsFromNotes(order.slaNotes, profile);
  if (order.stage === 'Settled') {
    return {
      elapsedDays: 0,
      auditTargetDays: targets.auditDays,
      codTargetDays: targets.codDays,
      settlementTargetDays: targets.settlementDays,
      activeMilestone: 'Completed',
      daysRemaining: 0,
      status: 'Completed',
    };
  }

  const startMs = order.scheduledPickupDate
    ? new Date(order.scheduledPickupDate).getTime()
    : Date.now();
  const safeStart = Number.isNaN(startMs) ? Date.now() : startMs;
  const elapsedDays = Math.max(0, Math.floor((Date.now() - safeStart) / 86400000));

  let activeMilestone: OrderSlaSnapshot['activeMilestone'] = 'Audit';
  let target = targets.auditDays;

  if (order.stage === 'Sanitization') {
    activeMilestone = 'COD';
    target = targets.codDays;
  } else if (order.stage === 'Remarketing') {
    activeMilestone = 'Settlement';
    target = targets.settlementDays;
  }

  const daysRemaining = target - elapsedDays;
  const status: OrderSlaSnapshot['status'] =
    daysRemaining < 0 ? 'Breached' : daysRemaining <= 1 ? 'Due Soon' : 'On Track';

  return {
    elapsedDays,
    auditTargetDays: targets.auditDays,
    codTargetDays: targets.codDays,
    settlementTargetDays: targets.settlementDays,
    activeMilestone,
    daysRemaining,
    status,
  };
}

// ============================================================================
// 2. GROSS / TARE / NET & MANIFEST EXCEPTION PARSING (Stage 3: Dock Intake)
// ============================================================================

export function parseAssetTareAndException(asset: Asset): ParsedTareWeights {
  const specs = asset.specs || '';
  const netKgFallback = Math.round((asset.weightLbs || 0) * 0.453592 * 100) / 100;

  const weightMatch = specs.match(/G:([0-9.]+)\s*T:([0-9.]+)\s*N:([0-9.]+)/i);
  const binMatch = specs.match(/Pkg:([^·\]]+)/i);

  let exceptionType: ParsedTareWeights['exceptionType'] = null;
  if (/\[EX-UNMAN\]/i.test(specs)) exceptionType = 'Unmanifested';
  else if (/\[EX-DMG\]/i.test(specs) || asset.disposition === 'Quarantine') exceptionType = 'Damaged';
  else if (/\[EX-SHORT\]/i.test(specs)) exceptionType = 'Shortage';

  return {
    grossKg: weightMatch ? Number(weightMatch[1]) : null,
    tareKg: weightMatch ? Number(weightMatch[2]) : null,
    netKg: weightMatch ? Number(weightMatch[3]) : netKgFallback,
    packaging: binMatch ? binMatch[1].trim() : null,
    exceptionType,
  };
}

export function getDockExceptionResolutions(
  ownerId: string
): Record<string, DockExceptionResolution> {
  return readStorage<Record<string, DockExceptionResolution>>(`dock_exceptions:${ownerId}`, {});
}

export function saveDockExceptionResolution(
  ownerId: string,
  resolution: DockExceptionResolution
): void {
  const map = getDockExceptionResolutions(ownerId);
  map[resolution.orderId] = resolution;
  writeStorage(`dock_exceptions:${ownerId}`, map);
}

// ============================================================================
// 3. DEMANUFACTURING MASS-BALANCE YIELD (Stage 4: Processing & Inventory)
// ============================================================================

export function getMassBalanceBatches(
  ownerId: string,
  orders: Order[],
  assets: Asset[]
): Record<string, MassBalanceBatch> {
  const saved = readStorage<Record<string, MassBalanceBatch>>(`mass_balance:${ownerId}`, {});

  // Build intelligent defaults for any inbound order that has scrap/e-waste lots if not yet customized
  const result: Record<string, MassBalanceBatch> = { ...saved };
  orders.forEach((ord) => {
    if (!ord.orderNumber.toUpperCase().startsWith('IN')) return;
    if (result[ord.id]) return;

    const lotAssets = assets.filter((a) => a.orderId === ord.id);
    const inboundNetKg =
      Math.round(
        lotAssets.reduce((sum, a) => sum + parseAssetTareAndException(a).netKg, 0) * 10
      ) / 10;

    if (inboundNetKg <= 0) return;

    const ferrousKg = Math.round(inboundNetKg * 0.42 * 10) / 10;
    const alumKg = Math.round(inboundNetKg * 0.16 * 10) / 10;
    const pcbKg = Math.round(inboundNetKg * 0.11 * 10) / 10;
    const copperKg = Math.round(inboundNetKg * 0.08 * 10) / 10;
    const plasticKg = Math.round(inboundNetKg * 0.19 * 10) / 10;
    const battKg = Math.round(inboundNetKg * 0.015 * 10) / 10;

    result[ord.id] = {
      orderId: ord.id,
      orderNumber: ord.orderNumber,
      inboundNetKg,
      processedDate: ord.scheduledPickupDate || new Date().toISOString().slice(0, 10),
      notes: 'Standard AS/NZS 5377 mechanical separation & demanufacturing recovery profile.',
      fractions: [
        {
          id: `${ord.id}-steel`,
          skuCode: 'MAT-MET-STEEL',
          materialName: 'Shredded Ferrous Steel & Chassis Scrap',
          groupCode: 'GRP-METALS',
          outputWeightKg: ferrousKg,
          outboundOrderNumber: 'OUT-15290',
          downstreamVendorName: 'InfraBuild Recycling Pty Ltd',
          weighbridgeDocket: `WB-${ord.orderNumber.replace(/[^0-9]/g, '') || '4401'}-FE`,
        },
        {
          id: `${ord.id}-alum`,
          skuCode: 'MAT-MET-ALUM',
          materialName: 'Aluminium Irony & Clean Extrusion',
          groupCode: 'GRP-METALS',
          outputWeightKg: alumKg,
          outboundOrderNumber: 'OUT-15290',
          downstreamVendorName: 'InfraBuild Recycling Pty Ltd',
          weighbridgeDocket: `WB-${ord.orderNumber.replace(/[^0-9]/g, '') || '4401'}-AL`,
        },
        {
          id: `${ord.id}-pcb`,
          skuCode: 'MAT-PM-PCB',
          materialName: 'High-Grade Motherboards, RAM & Server PCBs',
          groupCode: 'GRP-PRECIOUS',
          outputWeightKg: pcbKg,
          outboundOrderNumber: 'OUT-15308',
          downstreamVendorName: 'Pacific Smelting & Refining AU',
          weighbridgeDocket: `WB-${ord.orderNumber.replace(/[^0-9]/g, '') || '4401'}-PB`,
        },
        {
          id: `${ord.id}-cu`,
          skuCode: 'MAT-PM-COPPER',
          materialName: 'Granulated Copper & High-Grade Cable',
          groupCode: 'GRP-PRECIOUS',
          outputWeightKg: copperKg,
          outboundOrderNumber: 'OUT-15308',
          downstreamVendorName: 'Pacific Smelting & Refining AU',
          weighbridgeDocket: `WB-${ord.orderNumber.replace(/[^0-9]/g, '') || '4401'}-CU`,
        },
        {
          id: `${ord.id}-plas`,
          skuCode: 'MAT-NON-PLAS',
          materialName: 'Sorted E-Waste Plastics & Residual Waste',
          groupCode: 'GRP-NON-NTCRS',
          outputWeightKg: plasticKg,
          outboundOrderNumber: 'OUT-15308',
          downstreamVendorName: 'Southern Polymer Reclaimers',
          weighbridgeDocket: `WB-${ord.orderNumber.replace(/[^0-9]/g, '') || '4401'}-PL`,
        },
        {
          id: `${ord.id}-batt`,
          skuCode: 'MAT-HAZ-BATT',
          materialName: 'Segregated Lithium-Ion & Embedded Batteries',
          groupCode: 'GRP-HAZMAT',
          outputWeightKg: battKg,
          outboundOrderNumber: 'OUT-HAZ-01',
          downstreamVendorName: 'Envirostream Battery Recovery AU',
          weighbridgeDocket: `WB-${ord.orderNumber.replace(/[^0-9]/g, '') || '4401'}-HZ`,
        },
      ],
    };
  });

  return result;
}

export function saveMassBalanceBatch(ownerId: string, batch: MassBalanceBatch): void {
  const saved = readStorage<Record<string, MassBalanceBatch>>(`mass_balance:${ownerId}`, {});
  saved[batch.orderId] = batch;
  writeStorage(`mass_balance:${ownerId}`, saved);
}

// ============================================================================
// 4. DOWNSTREAM VENDOR COMPLIANCE REGISTER (Stage 4/5: R2v3 / AS/NZS 5377)
// ============================================================================

export function getDownstreamComplianceRegister(
  ownerId: string,
  vendors: Vendor[]
): DownstreamCertRecord[] {
  const saved = readStorage<Record<string, DownstreamCertRecord>>(`downstream_certs:${ownerId}`, {});

  const downstreamVendors = vendors.filter(
    (v) =>
      v.category === 'Downstream Recycler' ||
      v.companyName.toLowerCase().includes('recycl') ||
      v.companyName.toLowerCase().includes('smelt') ||
      v.companyName.toLowerCase().includes('metal')
  );

  const built: DownstreamCertRecord[] = downstreamVendors.map((v, idx) => {
    if (saved[v.id]) return saved[v.id];
    const expiryYear = idx % 3 === 1 ? '2026-12-30' : '2027-09-30';
    const daysLeft = Math.floor((new Date(expiryYear).getTime() - Date.now()) / 86400000);
    return {
      vendorId: v.id,
      vendorName: v.companyName,
      r2v3CertNumber: `R2V3-AU-${4810 + idx * 17}`,
      asNzs5377Cert: `AS5377-${2201 + idx * 11}`,
      iso14001Cert: `ISO14001-${9030 + idx * 5}`,
      epaLicenseNumber: `EPA-LIC-${71400 + idx * 123}`,
      certExpiryDate: expiryYear,
      permittedGroups:
        idx % 2 === 0
          ? ['GRP-METALS', 'GRP-NON-NTCRS', 'GRP-NTCRS']
          : ['GRP-PRECIOUS', 'GRP-HAZMAT', 'GRP-METALS'],
      auditStatus:
        daysLeft < 0 ? 'Audit Required' : daysLeft <= 60 ? 'Expiring Soon' : 'Approved',
      lastAuditDate: '2026-06-15',
    };
  });

  // Add default specialist downstream partners if workspace has few downstream vendors
  const extraDefaults: DownstreamCertRecord[] = [
    {
      vendorId: 'dsv-infrabuild',
      vendorName: 'InfraBuild Recycling Pty Ltd (Ferrous & Non-Ferrous)',
      r2v3CertNumber: 'R2V3-AU-5102',
      asNzs5377Cert: 'AS5377-3094',
      iso14001Cert: 'ISO14001-8812',
      epaLicenseNumber: 'EPA-NSW-21480',
      certExpiryDate: '2027-11-30',
      permittedGroups: ['GRP-METALS', 'GRP-NON-NTCRS'],
      auditStatus: 'Approved',
      lastAuditDate: '2026-07-02',
    },
    {
      vendorId: 'dsv-envirostream',
      vendorName: 'Envirostream Battery Recovery AU',
      r2v3CertNumber: 'R2V3-AU-6218',
      asNzs5377Cert: 'AS5377-4110',
      iso14001Cert: 'ISO14001-9415',
      epaLicenseNumber: 'EPA-VIC-88301',
      certExpiryDate: '2027-03-15',
      permittedGroups: ['GRP-HAZMAT'],
      auditStatus: 'Approved',
      lastAuditDate: '2026-05-20',
    },
  ];

  extraDefaults.forEach((def) => {
    const exists = built.some(
      (b) =>
        b.vendorId === def.vendorId ||
        b.vendorName.toLowerCase().includes(def.vendorName.split(' ')[0].toLowerCase())
    );
    if (!exists) {
      built.push(saved[def.vendorId] || def);
    }
  });

  // Include any custom saved entries
  Object.values(saved).forEach((rec) => {
    if (!built.some((b) => b.vendorId === rec.vendorId)) {
      built.push(rec);
    }
  });

  return built;
}

export function saveDownstreamCertRecord(ownerId: string, record: DownstreamCertRecord): void {
  const saved = readStorage<Record<string, DownstreamCertRecord>>(`downstream_certs:${ownerId}`, {});
  saved[record.vendorId] = record;
  writeStorage(`downstream_certs:${ownerId}`, saved);
}

// ============================================================================
// 5. 6-STEP SETTLEMENT & 3-WAY RECONCILIATION ENGINE (Stage 5)
// ============================================================================

export interface SettlementLineEvidence {
  assetId: string;
  assetTag: string;
  serialNumber: string;
  itemLabel: string;
  grade: AssetGrade;
  netKg: number;
  wipeStatus: Asset['wipeStatus'];
  disposition: Asset['disposition'];
  baselineValue: number;
  gradeDevaluation: number;
  actualValue: number;
  consignmentState: 'Sold / Realized' | 'Scrap Realized' | 'Consigned (Unsold)' | 'Quarantined';
}

export interface SixStepSettlementBreakdown {
  order: Order;
  contractProfile: ClientContractProfile | null;
  // Step 2: Baseline Valuation
  baselineValuation: number;
  // Step 3: Explicit Grade Devaluation Adjustments
  totalGradeDevaluation: number;
  // Realized & Estimated Resale + Scrap
  grossResaleRevenue: number;
  scrapRecoveryValue: number;
  // Step 4: Contracted Charges
  logisticsDeduction: number;
  processingDeduction: number;
  suggestedErasureDeduction: number;
  // Step 5: 3-Way Reconciliation Check
  expectedUnits: number;
  receivedUnits: number;
  auditedUnits: number;
  settledUnits: number;
  shortageUnits: number;
  unmanifestedUnits: number;
  failedWipeUnits: number;
  quarantinedUnits: number;
  threeWayPassed: boolean;
  // Step 6: Consignment & Asset-Level Evidence
  consignedOpenUnits: number;
  consignedOpenValue: number;
  lines: SettlementLineEvidence[];
}

export function buildSixStepSettlement(
  order: Order,
  lotAssets: Asset[],
  contractProfile: ClientContractProfile | null,
  scrapRatePerUnit: number
): SixStepSettlementBreakdown {
  const devalMap: Record<AssetGrade, number> = contractProfile?.gradeDevaluationPct || {
    'Grade A': 0,
    'Grade B': 20,
    'Grade C': 45,
    'Scrap / Harvest': 85,
  };

  let baselineValuation = 0;
  let totalGradeDevaluation = 0;
  let grossResaleRevenue = 0;
  let scrapRecoveryValue = 0;
  let unmanifestedUnits = 0;
  let failedWipeUnits = 0;
  let quarantinedUnits = 0;
  let consignedOpenUnits = 0;
  let consignedOpenValue = 0;

  const lines: SettlementLineEvidence[] = lotAssets.map((a) => {
    const parsed = parseAssetTareAndException(a);
    if (parsed.exceptionType === 'Unmanifested') unmanifestedUnits += 1;
    if (a.wipeStatus === 'Failed') failedWipeUnits += 1;
    if (a.disposition === 'Quarantine') quarantinedUnits += 1;

    const isScrap = a.disposition === 'Downstream Recycle' || a.grade === 'Scrap / Harvest';
    const actualVal = isScrap
      ? Math.round((a.weightLbs || 0) * scrapRatePerUnit * 100) / 100
      : a.soldPrice > 0
      ? a.soldPrice
      : a.estimatedValue || 0;

    const devalPct = devalMap[a.grade] ?? 0;
    let baselineVal = actualVal;
    let gradeDeval = 0;

    if (!isScrap && devalPct > 0 && devalPct < 95 && actualVal > 0) {
      baselineVal = Math.round((actualVal / (1 - devalPct / 100)) * 100) / 100;
      gradeDeval = Math.round((baselineVal - actualVal) * 100) / 100;
    }

    baselineValuation += baselineVal;
    totalGradeDevaluation += gradeDeval;

    if (isScrap) {
      scrapRecoveryValue += actualVal;
    } else {
      grossResaleRevenue += actualVal;
    }

    let consignmentState: SettlementLineEvidence['consignmentState'] = 'Consigned (Unsold)';
    if (a.disposition === 'Quarantine') {
      consignmentState = 'Quarantined';
    } else if (isScrap) {
      consignmentState = 'Scrap Realized';
    } else if (a.disposition === 'Sold' || a.soldPrice > 0) {
      consignmentState = 'Sold / Realized';
    } else {
      consignmentState = 'Consigned (Unsold)';
      consignedOpenUnits += 1;
      consignedOpenValue += actualVal;
    }

    return {
      assetId: a.id,
      assetTag: a.assetTag,
      serialNumber: a.serialNumber,
      itemLabel: `${a.manufacturer.split('·')[0].trim()} ${a.model}`,
      grade: a.grade,
      netKg: parsed.netKg,
      wipeStatus: a.wipeStatus,
      disposition: a.disposition,
      baselineValue: Math.round(baselineVal * 100) / 100,
      gradeDevaluation: Math.round(gradeDeval * 100) / 100,
      actualValue: Math.round(actualVal * 100) / 100,
      consignmentState,
    };
  });

  const receivedUnits = Math.max(order.receivedUnitCount, lotAssets.length);
  const auditedUnits = lotAssets.length;
  const settledUnits = lotAssets.filter((a) => a.disposition !== 'Quarantine').length;
  const shortageUnits = Math.max(0, order.expectedUnitCount - receivedUnits);

  const wipedCount = lotAssets.filter((a) => a.wipeStatus === 'Passed').length;
  const erasureRate = contractProfile?.erasureFeePerUnit ?? 15;

  const threeWayPassed =
    shortageUnits === 0 &&
    failedWipeUnits === 0 &&
    quarantinedUnits === 0 &&
    receivedUnits === auditedUnits &&
    auditedUnits === settledUnits;

  return {
    order,
    contractProfile,
    baselineValuation: Math.round(baselineValuation * 100) / 100,
    totalGradeDevaluation: Math.round(totalGradeDevaluation * 100) / 100,
    grossResaleRevenue: Math.round(grossResaleRevenue * 100) / 100,
    scrapRecoveryValue: Math.round(scrapRecoveryValue * 100) / 100,
    logisticsDeduction: order.logisticsFee || 0,
    processingDeduction: order.processingFee || 0,
    suggestedErasureDeduction: Math.round(wipedCount * erasureRate * 100) / 100,
    expectedUnits: order.expectedUnitCount,
    receivedUnits,
    auditedUnits,
    settledUnits,
    shortageUnits,
    unmanifestedUnits,
    failedWipeUnits,
    quarantinedUnits,
    threeWayPassed,
    consignedOpenUnits,
    consignedOpenValue: Math.round(consignedOpenValue * 100) / 100,
    lines,
  };
}
