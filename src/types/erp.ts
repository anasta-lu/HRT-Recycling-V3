import { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'USD' | 'AUD' | 'CAD' | 'EUR' | 'GBP';
export type WeightUnit = 'lbs' | 'kg';
export type CertificationType =
  | 'R2v3'
  | 'e-Stewards'
  | 'NAID AAA'
  | 'ISO 14001'
  | 'ISO 27001'
  | 'HIPAA'
  | 'AS/NZS 5377'
  | 'NTCRS';

export type ContractType =
  | 'Revenue Share'
  | 'Fee-for-Service'
  | 'Hybrid ITAD'
  | 'Enterprise SLA';

export type ComplianceStandard =
  | 'NIST 800-88 Purge'
  | 'NIST 800-88 Clear'
  | 'DoD 5220.22-M'
  | 'Physical Shredding';

export type ClientStatus = 'Active' | 'Onboarding' | 'Inactive';

export type ServiceType =
  | 'ITAD Revenue Share'
  | 'Fee-for-Service Recycling'
  | 'Data Center Decommission'
  | 'Lease Return';

export type OrderStage =
  | 'Scheduled'
  | 'In Transit'
  | 'Receiving'
  | 'Auditing'
  | 'Sanitization'
  | 'Remarketing'
  | 'Settled';

export type AssetCategory =
  | 'Laptop'
  | 'Server'
  | 'Desktop'
  | 'Networking'
  | 'Storage Drive'
  | 'Mobile'
  | 'Monitor'
  | 'Scrap Lot';

export type AssetGrade = 'Grade A' | 'Grade B' | 'Grade C' | 'Scrap / Harvest';

export type AssetDisposition =
  | 'Intake Queue'
  | 'In Stock'
  | 'Listed'
  | 'Sold'
  | 'Downstream Recycle'
  | 'Quarantine';

export type WipeMethod =
  | 'NIST 800-88 Purge'
  | 'NIST 800-88 Clear'
  | 'DoD 5220.22-M'
  | 'Physical Shredding'
  | 'Not Applicable';

export type WipeStatus = 'Pending' | 'In Progress' | 'Passed' | 'Failed' | 'Not Required';

export type SalesChannel =
  | 'eBay Enterprise'
  | 'Amazon Renewed'
  | 'BrokerBin'
  | 'Direct B2B'
  | 'Web Store';

export type FulfillmentStatus = 'Allocated' | 'Packed' | 'Shipped' | 'Delivered';

export type SettlementStatus = 'Draft' | 'Pending Review' | 'Approved' | 'Paid';

export type WarehouseStatus = 'Active' | 'Maintenance' | 'Inactive';

export type InvoiceType =
  | 'Fee-for-Service'
  | 'Remarketing Sale'
  | 'Logistics & Freight'
  | 'Compliance Audit';

export type InvoiceStatus = 'Draft' | 'Sent' | 'Partially Paid' | 'Paid' | 'Overdue';

export type VendorCategory =
  | 'Downstream Recycler'
  | 'Freight & Logistics'
  | 'Data Erasure Licensing'
  | 'Packaging & Consumables'
  | 'Facility & Utilities';

export type PaymentTerms = 'Due on Receipt' | 'Net 14' | 'Net 30' | 'Net 45';

export type BillCategory =
  | 'Downstream Processing'
  | 'Linehaul Freight'
  | 'Erasure Licenses'
  | 'Warehouse Ops'
  | 'Equipment';

export type BillStatus = 'Draft' | 'Approved' | 'Paid' | 'Overdue';

export type GlAccountType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense';
export type NormalBalance = 'Debit' | 'Credit';
export type TaxCode = 'GST Free' | 'GST 10%' | 'BAS Excluded' | 'Input Taxed';
export type JournalSourceModule = 'AR' | 'AP' | 'Settlement' | 'Manual';

export type UserRole =
  | 'Admin'
  | 'Operations Manager'
  | 'Warehouse Tech'
  | 'Compliance Officer'
  | 'Sales Rep'
  | 'Finance';

export type MemberStatus = 'Active' | 'Invited' | 'Disabled';

export type ErpModule =
  | 'dashboard'
  | 'warehouses'
  | 'orders'
  | 'receiving'
  | 'inventory'
  | 'sanitization'
  | 'remarketing'
  | 'settlements'
  | 'ar'
  | 'ap'
  | 'accounting'
  | 'clients'
  | 'team'
  | 'integrations'
  | 'training'
  | 'settings';

export const CERTIFICATIONS_LIST: CertificationType[] = [
  'AS/NZS 5377',
  'NTCRS',
  'R2v3',
  'e-Stewards',
  'NAID AAA',
  'ISO 14001',
  'ISO 27001',
  'HIPAA',
];

export const ORDER_STAGES: OrderStage[] = [
  'Scheduled',
  'In Transit',
  'Receiving',
  'Auditing',
  'Sanitization',
  'Remarketing',
  'Settled',
];

export const ASSET_CATEGORIES: AssetCategory[] = [
  'Laptop',
  'Server',
  'Desktop',
  'Networking',
  'Storage Drive',
  'Mobile',
  'Monitor',
  'Scrap Lot',
];

export const ASSET_GRADES: AssetGrade[] = [
  'Grade A',
  'Grade B',
  'Grade C',
  'Scrap / Harvest',
];

export const ASSET_DISPOSITIONS: AssetDisposition[] = [
  'Intake Queue',
  'In Stock',
  'Listed',
  'Sold',
  'Downstream Recycle',
  'Quarantine',
];

export const WIPE_METHODS: WipeMethod[] = [
  'NIST 800-88 Purge',
  'NIST 800-88 Clear',
  'DoD 5220.22-M',
  'Physical Shredding',
  'Not Applicable',
];

export const SALES_CHANNELS: SalesChannel[] = [
  'eBay Enterprise',
  'Amazon Renewed',
  'BrokerBin',
  'Direct B2B',
  'Web Store',
];

export const USER_ROLES: UserRole[] = [
  'Admin',
  'Operations Manager',
  'Warehouse Tech',
  'Compliance Officer',
  'Sales Rep',
  'Finance',
];

export const ORACLE_ENTITIES = [
  { code: '101', name: 'Ezy Recycling Pty Ltd' },
  { code: '102', name: 'Ezy Refining Pty Ltd' },
  { code: '103', name: 'Ezy Solar Pty Ltd' },
  { code: '100', name: 'Ezy Recycling Holdings Ltd' },
] as const;

export const GL_DEPARTMENTS = [
  '2100 · Wetherill Park Recycling Plant (NSW)',
  '2200 · Truganina Recycling Plant (VIC)',
  '2300 · Berrinba Processing Depot (QLD)',
  '2400 · Rutherford Solar & Granulator (NSW)',
  '3100 · Logistics & Fleet Operations',
  '4100 · Compliance & Erasure Lab',
  '5100 · Commercial & Remarketing Sales',
  '1000 · Corporate & Executive HQ',
] as const;

export const GL_STREAMS = [
  '101 · NTCRS & Co-Regulatory IPR',
  '201 · E-Waste & Corporate Gate Fees',
  '301 · Base Metals (Steel/Alum/Cable)',
  '305 · Precious & Granulated Copper',
  '401 · ITAD & Hardware Remarketing',
  '501 · Inbound Freight & Cage Hire',
  '900 · Corporate & Shared Overhead',
  '000 · Balance Sheet / Unallocated',
] as const;

export const ORACLE_INTERCOMPANY = [
  { code: '000', name: 'Third Party (External)' },
  { code: '101', name: 'Ezy Recycling Pty Ltd' },
  { code: '102', name: 'Ezy Refining Pty Ltd' },
  { code: '103', name: 'Ezy Solar Pty Ltd' },
  { code: '100', name: 'Ezy Recycling Holdings Ltd' },
] as const;

export interface OracleHierarchyTree {
  id: string;
  label: string;
  costCenterPrefixes: string[];
}

export const ORACLE_HIERARCHY_TREES: OracleHierarchyTree[] = [
  {
    id: 'TREE_NSW',
    label: 'Tree: All NSW Operations (Wetherill Park + Rutherford)',
    costCenterPrefixes: ['2100', '2400'],
  },
  {
    id: 'TREE_PLANTS',
    label: 'Tree: All Recycling & Processing Plants (2100–2400)',
    costCenterPrefixes: ['2100', '2200', '2300', '2400'],
  },
  {
    id: 'TREE_CORP',
    label: 'Tree: Corporate, Logistics & Commercial (1000/3100/4100/5100)',
    costCenterPrefixes: ['1000', '3100', '4100', '5100'],
  },
];

export function deriveOracleCostCenterFromWarehouse(warehouseCode: string): string {
  const code = (warehouseCode || '').toUpperCase();
  if (code.includes('WP1') || code.includes('SYD')) return '2100 · Wetherill Park Recycling Plant (NSW)';
  if (code.includes('TRG') || code.includes('MEL')) return '2200 · Truganina Recycling Plant (VIC)';
  if (code.includes('BRN') || code.includes('BNE') || code.includes('QLD'))
    return '2300 · Berrinba Processing Depot (QLD)';
  if (code.includes('RTH')) return '2400 · Rutherford Solar & Granulator (NSW)';
  return '1000 · Corporate & Executive HQ';
}

export function extractSegmentCode(label: string, fallback: string, length: number): string {
  const match = (label || '').trim().match(/^(\d{3,5})/);
  if (match && match[1]) return match[1].padStart(length, '0').slice(0, length);
  return fallback;
}

export function buildOracleAccountString(params: {
  entity?: string;
  costCenterLabel: string;
  naturalAccountLabel: string;
  streamLabel: string;
  clientOrIcCode?: string;
}): string {
  const seg1 = params.entity || '101';
  const seg2 = extractSegmentCode(params.costCenterLabel, '1000', 4);
  const seg3 = extractSegmentCode(params.naturalAccountLabel, '11100', 5);
  const isBalanceSheet = seg3.startsWith('1') || seg3.startsWith('2') || seg3.startsWith('3');
  const seg4 = isBalanceSheet ? '000' : extractSegmentCode(params.streamLabel, '000', 3);
  const icMatch = (params.clientOrIcCode || '').match(/^IC-(\d{3})/);
  const seg5 = icMatch ? icMatch[1] : '000';
  const seg6 = '000';
  return `${seg1}.${seg2}.${seg3}.${seg4}.${seg5}.${seg6}`;
}

export function validateOracleCvr(
  naturalAccountLabel: string,
  costCenterLabel: string,
  streamLabel: string
): string | null {
  const nat = extractSegmentCode(naturalAccountLabel, '00000', 5);
  const cc = extractSegmentCode(costCenterLabel, '1000', 4);
  const stream = extractSegmentCode(streamLabel, '000', 3);
  const isBalanceSheet = nat.startsWith('1') || nat.startsWith('2') || nat.startsWith('3');
  if (isBalanceSheet && stream !== '000') {
    return 'CVR-01: Balance Sheet accounts (1xxxx–3xxxx) must use Revenue Stream 000 · Balance Sheet / Unallocated.';
  }
  if (cc === '1000' && nat.startsWith('5')) {
    return 'CVR-02: Corporate HQ Cost Center (1000) cannot post directly to Plant Direct COGS (5xxxx). Select a plant cost center (2100–2400) or Logistics (3100).';
  }
  return null;
}

export type OrderDirection = 'Sales Order' | 'Inbound' | 'Outbound';

export function getOrderDirection(orderNumber: string): OrderDirection {
  const upper = (orderNumber || '').trim().toUpperCase();
  if (upper.startsWith('SO')) return 'Sales Order';
  if (upper.startsWith('OUT')) return 'Outbound';
  return 'Inbound';
}

export function extractParentSoNumber(slaNotes: string): string | null {
  const match = (slaNotes || '').match(/\[SO-REF:\s*([A-Z0-9_-]+)\]/i);
  return match && match[1] ? match[1].toUpperCase() : null;
}

export function isCustomerRcti(inv: { invoiceNumber: string; notes?: string }): boolean {
  const num = (inv.invoiceNumber || '').trim().toUpperCase();
  const notes = (inv.notes || '').toUpperCase();
  return num.startsWith('RCTI') || notes.includes('[CUSTOMER_RCTI]');
}

export interface RemittanceReconInfo {
  remittanceRef: string | null;
  bankDate: string | null;
  receivedAmount: number | null;
  variance: number | null;
  erpRef: string | null;
}

export function parseRemittanceInfo(notes: string): RemittanceReconInfo {
  const text = notes || '';
  const remMatch = text.match(/Remittance:\s*([^|\]]+)/i);
  const dateMatch = text.match(/BankDate:\s*([0-9-]+)/i);
  const amtMatch = text.match(/Received:\s*\$?([0-9.,-]+)/i);
  const varMatch = text.match(/Variance:\s*\$?([0-9.,-]+)/i);
  const erpMatch = text.match(/Finalized in [^:]+:\s*([^\]]+)/i);
  return {
    remittanceRef: remMatch ? remMatch[1].trim() : null,
    bankDate: dateMatch ? dateMatch[1].trim() : null,
    receivedAmount: amtMatch ? Number(amtMatch[1].replace(/,/g, '')) : null,
    variance: varMatch ? Number(varMatch[1].replace(/,/g, '')) : null,
    erpRef: erpMatch ? erpMatch[1].trim() : null,
  };
}

export type ExternalErpSystem = 'Oracle Fusion' | 'NetSuite' | 'Xero' | 'MYOB';

export const EXTERNAL_ERP_SYSTEMS: ExternalErpSystem[] = [
  'Oracle Fusion',
  'NetSuite',
  'Xero',
  'MYOB',
];

export type ControlledMaterialGroupCode =
  | 'GRP-NTCRS'
  | 'GRP-NON-NTCRS'
  | 'GRP-METALS'
  | 'GRP-PRECIOUS'
  | 'GRP-HAZMAT'
  | 'GRP-ITAD';

export interface ControlledMaterialGroup {
  code: ControlledMaterialGroupCode;
  name: string;
  regulatoryClass: string;
  defaultGlNaturalAccount: string;
  defaultGlRevenueStream: string;
  description: string;
}

export interface ControlledMasterItem {
  skuCode: string;
  groupCode: ControlledMaterialGroupCode;
  groupName: string;
  itemName: string;
  assetCategory: AssetCategory;
  uom: 'kg' | 'Tonnes' | 'Units';
  defaultRateAud: number;
  defaultWeightKg: number;
  defaultGrade: AssetGrade;
  defaultWipeMethod: WipeMethod;
  glNaturalAccount: string;
  glRevenueStream: string;
  allowSerialOverride: boolean;
}

export const CONTROLLED_MATERIAL_GROUPS: ControlledMaterialGroup[] = [
  {
    code: 'GRP-NTCRS',
    name: 'NTCRS Regulated E-Waste',
    regulatoryClass: 'NTCRS / AS/NZS 5377',
    defaultGlNaturalAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
    defaultGlRevenueStream: '101 · NTCRS & Co-Regulatory IPR',
    description: 'Co-regulatory TV, computer, monitor, printer & peripheral recycling streams',
  },
  {
    code: 'GRP-NON-NTCRS',
    name: 'Non-NTCRS & Commercial E-Waste',
    regulatoryClass: 'AS/NZS 5377 Commercial',
    defaultGlNaturalAccount: '41200 · E-Waste, Corporate & Solar Gate Fees',
    defaultGlRevenueStream: '201 · E-Waste & Corporate Gate Fees',
    description: 'Commercial whitegoods, mixed e-waste, plastics & residual gate-fee intake',
  },
  {
    code: 'GRP-METALS',
    name: 'Base & Ferrous Metals (Scrap Offtake)',
    regulatoryClass: 'Commodity Scrap (RCTI)',
    defaultGlNaturalAccount: '41300 · Refined Commodities & Scrap Offtake',
    defaultGlRevenueStream: '301 · Base Metals (Steel/Alum/Cable)',
    description: 'Sorted steel, aluminium irony, insulated cable & bulk metal offtake',
  },
  {
    code: 'GRP-PRECIOUS',
    name: 'Precious Metals & High-Grade Boards',
    regulatoryClass: 'Refinery Feedstock',
    defaultGlNaturalAccount: '41300 · Refined Commodities & Scrap Offtake',
    defaultGlRevenueStream: '305 · Precious & Granulated Copper',
    description: 'Granulated copper, server motherboards, gold-finger RAM & telecom PCBs',
  },
  {
    code: 'GRP-HAZMAT',
    name: 'Hazardous & Battery Streams',
    regulatoryClass: 'EPA Hazardous / Segregated',
    defaultGlNaturalAccount: '51500 · Downstream Waste & Environmental Disposal',
    defaultGlRevenueStream: '201 · E-Waste & Corporate Gate Fees',
    description: 'Embedded lithium-ion, NiMH, UPS lead-acid batteries & mercury-bearing lamps',
  },
  {
    code: 'GRP-ITAD',
    name: 'ITAD Remarketable Hardware',
    regulatoryClass: 'NIST 800-88 / R2v3 Reuse',
    defaultGlNaturalAccount: '41400 · ITAD Processing & Hardware Remarketing',
    defaultGlRevenueStream: '401 · ITAD & Hardware Remarketing',
    description: 'Serialized enterprise laptops, servers, desktops & networking for certified reuse',
  },
];

export const CONTROLLED_MASTER_ITEMS: ControlledMasterItem[] = [
  // Group 1: NTCRS Regulated E-Waste
  {
    skuCode: 'MAT-NTCRS-COMP',
    groupCode: 'GRP-NTCRS',
    groupName: 'NTCRS Regulated E-Waste',
    itemName: 'NTCRS Computers & Peripherals (Bulk Bin)',
    assetCategory: 'Desktop',
    uom: 'kg',
    defaultRateAud: 0.3,
    defaultWeightKg: 65,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Physical Shredding',
    glNaturalAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
    glRevenueStream: '101 · NTCRS & Co-Regulatory IPR',
    allowSerialOverride: false,
  },
  {
    skuCode: 'MAT-NTCRS-DISP',
    groupCode: 'GRP-NTCRS',
    groupName: 'NTCRS Regulated E-Waste',
    itemName: 'NTCRS Flatscreen Displays & TVs',
    assetCategory: 'Monitor',
    uom: 'kg',
    defaultRateAud: 0.5,
    defaultWeightKg: 35,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Physical Shredding',
    glNaturalAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
    glRevenueStream: '101 · NTCRS & Co-Regulatory IPR',
    allowSerialOverride: false,
  },
  {
    skuCode: 'MAT-NTCRS-PRN',
    groupCode: 'GRP-NTCRS',
    groupName: 'NTCRS Regulated E-Waste',
    itemName: 'NTCRS Printers & Multi-Function Devices',
    assetCategory: 'Scrap Lot',
    uom: 'kg',
    defaultRateAud: 0.45,
    defaultWeightKg: 58,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Physical Shredding',
    glNaturalAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
    glRevenueStream: '101 · NTCRS & Co-Regulatory IPR',
    allowSerialOverride: false,
  },
  {
    skuCode: 'MAT-NTCRS-FEED',
    groupCode: 'GRP-NTCRS',
    groupName: 'NTCRS Regulated E-Waste',
    itemName: 'NTCRS Shredder Processing Feedstock',
    assetCategory: 'Scrap Lot',
    uom: 'kg',
    defaultRateAud: 0.35,
    defaultWeightKg: 110,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Physical Shredding',
    glNaturalAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
    glRevenueStream: '101 · NTCRS & Co-Regulatory IPR',
    allowSerialOverride: false,
  },
  // Group 2: Non-NTCRS & Commercial E-Waste
  {
    skuCode: 'MAT-NON-MIX',
    groupCode: 'GRP-NON-NTCRS',
    groupName: 'Non-NTCRS & Commercial E-Waste',
    itemName: 'Non-NTCRS Mixed Commercial E-Waste',
    assetCategory: 'Scrap Lot',
    uom: 'kg',
    defaultRateAud: 0.4,
    defaultWeightKg: 40,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Not Applicable',
    glNaturalAccount: '41200 · E-Waste, Corporate & Solar Gate Fees',
    glRevenueStream: '201 · E-Waste & Corporate Gate Fees',
    allowSerialOverride: false,
  },
  {
    skuCode: 'MAT-NON-PLAS',
    groupCode: 'GRP-NON-NTCRS',
    groupName: 'Non-NTCRS & Commercial E-Waste',
    itemName: 'Sorted E-Waste Plastics & Residual Waste',
    assetCategory: 'Scrap Lot',
    uom: 'kg',
    defaultRateAud: 0.4,
    defaultWeightKg: 250,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Not Applicable',
    glNaturalAccount: '41200 · E-Waste, Corporate & Solar Gate Fees',
    glRevenueStream: '201 · E-Waste & Corporate Gate Fees',
    allowSerialOverride: false,
  },
  // Group 3: Base & Ferrous Metals
  {
    skuCode: 'MAT-MET-ALUM',
    groupCode: 'GRP-METALS',
    groupName: 'Base & Ferrous Metals (Scrap Offtake)',
    itemName: 'Aluminium Irony & Clean Extrusion',
    assetCategory: 'Scrap Lot',
    uom: 'Tonnes',
    defaultRateAud: 1180,
    defaultWeightKg: 2360,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Not Applicable',
    glNaturalAccount: '41300 · Refined Commodities & Scrap Offtake',
    glRevenueStream: '301 · Base Metals (Steel/Alum/Cable)',
    allowSerialOverride: false,
  },
  {
    skuCode: 'MAT-MET-STEEL',
    groupCode: 'GRP-METALS',
    groupName: 'Base & Ferrous Metals (Scrap Offtake)',
    itemName: 'Shredded Ferrous Steel & Chassis Scrap',
    assetCategory: 'Scrap Lot',
    uom: 'Tonnes',
    defaultRateAud: 340,
    defaultWeightKg: 1000,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Not Applicable',
    glNaturalAccount: '41300 · Refined Commodities & Scrap Offtake',
    glRevenueStream: '301 · Base Metals (Steel/Alum/Cable)',
    allowSerialOverride: false,
  },
  // Group 4: Precious Metals & High-Grade Boards
  {
    skuCode: 'MAT-PM-COPPER',
    groupCode: 'GRP-PRECIOUS',
    groupName: 'Precious Metals & High-Grade Boards',
    itemName: 'Granulated Copper & High-Grade Cable',
    assetCategory: 'Scrap Lot',
    uom: 'kg',
    defaultRateAud: 11.5,
    defaultWeightKg: 500,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Not Applicable',
    glNaturalAccount: '41300 · Refined Commodities & Scrap Offtake',
    glRevenueStream: '305 · Precious & Granulated Copper',
    allowSerialOverride: false,
  },
  {
    skuCode: 'MAT-PM-PCB',
    groupCode: 'GRP-PRECIOUS',
    groupName: 'Precious Metals & High-Grade Boards',
    itemName: 'High-Grade Motherboards, RAM & Server PCBs',
    assetCategory: 'Scrap Lot',
    uom: 'kg',
    defaultRateAud: 18.2,
    defaultWeightKg: 120,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Not Applicable',
    glNaturalAccount: '41300 · Refined Commodities & Scrap Offtake',
    glRevenueStream: '305 · Precious & Granulated Copper',
    allowSerialOverride: false,
  },
  // Group 5: Hazardous & Battery Streams
  {
    skuCode: 'MAT-HAZ-BATT',
    groupCode: 'GRP-HAZMAT',
    groupName: 'Hazardous & Battery Streams',
    itemName: 'Segregated Lithium-Ion & Embedded Batteries',
    assetCategory: 'Scrap Lot',
    uom: 'kg',
    defaultRateAud: 1.8,
    defaultWeightKg: 15,
    defaultGrade: 'Scrap / Harvest',
    defaultWipeMethod: 'Physical Shredding',
    glNaturalAccount: '51500 · Downstream Waste & Environmental Disposal',
    glRevenueStream: '201 · E-Waste & Corporate Gate Fees',
    allowSerialOverride: false,
  },
  // Group 6: ITAD Remarketable Hardware
  {
    skuCode: 'MAT-ITAD-LAP',
    groupCode: 'GRP-ITAD',
    groupName: 'ITAD Remarketable Hardware',
    itemName: 'Enterprise Business Laptop (Audited ITAD)',
    assetCategory: 'Laptop',
    uom: 'Units',
    defaultRateAud: 480,
    defaultWeightKg: 1.6,
    defaultGrade: 'Grade A',
    defaultWipeMethod: 'NIST 800-88 Purge',
    glNaturalAccount: '41400 · ITAD Processing & Hardware Remarketing',
    glRevenueStream: '401 · ITAD & Hardware Remarketing',
    allowSerialOverride: true,
  },
  {
    skuCode: 'MAT-ITAD-SRV',
    groupCode: 'GRP-ITAD',
    groupName: 'ITAD Remarketable Hardware',
    itemName: 'Data Center Rack Server & Storage Node',
    assetCategory: 'Server',
    uom: 'Units',
    defaultRateAud: 1650,
    defaultWeightKg: 21,
    defaultGrade: 'Grade A',
    defaultWipeMethod: 'NIST 800-88 Purge',
    glNaturalAccount: '41400 · ITAD Processing & Hardware Remarketing',
    glRevenueStream: '401 · ITAD & Hardware Remarketing',
    allowSerialOverride: true,
  },
  {
    skuCode: 'MAT-ITAD-NET',
    groupCode: 'GRP-ITAD',
    groupName: 'ITAD Remarketable Hardware',
    itemName: 'Enterprise Network Switch / Firewall',
    assetCategory: 'Networking',
    uom: 'Units',
    defaultRateAud: 620,
    defaultWeightKg: 5.5,
    defaultGrade: 'Grade A',
    defaultWipeMethod: 'NIST 800-88 Clear',
    glNaturalAccount: '41400 · ITAD Processing & Hardware Remarketing',
    glRevenueStream: '401 · ITAD & Hardware Remarketing',
    allowSerialOverride: true,
  },
];

export function getMasterItemByCode(skuCode: string): ControlledMasterItem | undefined {
  return CONTROLLED_MASTER_ITEMS.find((item) => item.skuCode === skuCode);
}

export function getMasterItemsByGroup(groupCode: ControlledMaterialGroupCode): ControlledMasterItem[] {
  return CONTROLLED_MASTER_ITEMS.filter((item) => item.groupCode === groupCode);
}

export const ROLE_ALLOWED_MODULES: Record<UserRole, ErpModule[]> = {
  Admin: [
    'dashboard', 'warehouses', 'orders', 'receiving', 'inventory', 'sanitization',
    'remarketing', 'settlements', 'ar', 'ap', 'accounting', 'clients', 'team',
    'integrations', 'training', 'settings',
  ],
  'Operations Manager': [
    'dashboard', 'warehouses', 'orders', 'receiving', 'inventory', 'sanitization',
    'remarketing', 'clients', 'team', 'training',
  ],
  'Warehouse Tech': ['dashboard', 'warehouses', 'orders', 'receiving', 'inventory', 'training'],
  'Compliance Officer': ['dashboard', 'orders', 'inventory', 'sanitization', 'clients', 'training'],
  'Sales Rep': ['dashboard', 'inventory', 'remarketing', 'clients', 'ar', 'training'],
  Finance: [
    'dashboard', 'settlements', 'ar', 'ap', 'accounting', 'clients', 'integrations', 'training',
  ],
};

export interface Organization {
  id: string;
  ownerId: string;
  companyName: string;
  workspaceCode: string;
  facilityName: string;
  facilityAddress: string;
  currency: CurrencyCode;
  weightUnit: WeightUnit;
  certifications: CertificationType[];
  orderPrefix: string;
  assetPrefix: string;
  defaultRevSharePct: number;
  defaultLogisticsFee: number;
  defaultProcessingFee: number;
  scrapRatePerUnit: number;
  taxId?: string;
  taxRatePct?: number;
  initialized: boolean;
  sampleSeeded: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Warehouse {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
  managerName: string;
  capacityPallets: number;
  status: WarehouseStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Client {
  id: string;
  ownerId: string;
  companyName: string;
  accountCode: string;
  industry: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  billingCity: string;
  contractType: ContractType;
  defaultRevSharePct: number;
  complianceStandard: ComplianceStandard;
  status: ClientStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Order {
  id: string;
  ownerId: string;
  orderNumber: string;
  clientId: string;
  clientName: string;
  serviceType: ServiceType;
  stage: OrderStage;
  scheduledPickupDate: string;
  facilityLocation: string;
  expectedUnitCount: number;
  receivedUnitCount: number;
  totalWeightLbs: number;
  revenueSharePct: number;
  logisticsFee: number;
  processingFee: number;
  slaNotes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Asset {
  id: string;
  ownerId: string;
  orderId: string;
  orderNumber: string;
  clientId: string;
  clientName: string;
  assetTag: string;
  serialNumber: string;
  category: AssetCategory;
  manufacturer: string;
  model: string;
  specs: string;
  grade: AssetGrade;
  weightLbs: number;
  warehouseCode?: string;
  binLocation: string;
  disposition: AssetDisposition;
  wipeMethod: WipeMethod;
  wipeTool: string;
  wipeStatus: WipeStatus;
  certificateId: string;
  estimatedValue: number;
  soldPrice: number;
  salesChannel: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SalesOrder {
  id: string;
  ownerId: string;
  soNumber: string;
  assetId: string;
  assetTag: string;
  serialNumber: string;
  itemSummary: string;
  orderId: string;
  buyerName: string;
  channel: SalesChannel;
  salePrice: number;
  channelFee: number;
  netProceeds: number;
  fulfillmentStatus: FulfillmentStatus;
  trackingNumber: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Settlement {
  id: string;
  ownerId: string;
  settlementNumber: string;
  orderId: string;
  orderNumber: string;
  clientId: string;
  clientName: string;
  grossResaleRevenue: number;
  scrapRecoveryValue: number;
  logisticsDeduction: number;
  processingDeduction: number;
  erasureDeduction: number;
  clientSharePct: number;
  netClientPayout: number;
  status: SettlementStatus;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ArInvoice {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  orderNumber: string;
  invoiceType: InvoiceType;
  issueDate: string;
  dueDate: string;
  subtotal: number;
  taxPct: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  status: InvoiceStatus;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Vendor {
  id: string;
  ownerId: string;
  vendorCode: string;
  companyName: string;
  category: VendorCategory;
  abnTaxId: string;
  contactName: string;
  contactEmail: string;
  cityState: string;
  paymentTerms: PaymentTerms;
  status: 'Active' | 'Inactive';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ApBill {
  id: string;
  ownerId: string;
  billNumber: string;
  vendorId: string;
  vendorName: string;
  warehouseCode: string;
  category: BillCategory;
  issueDate: string;
  dueDate: string;
  subtotal: number;
  taxPct: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  status: BillStatus;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface GlAccount {
  id: string;
  ownerId: string;
  accountCode: string;
  accountName: string;
  accountType: GlAccountType;
  normalBalance: NormalBalance;
  taxCode: TaxCode;
  description: string;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface JournalEntry {
  id: string;
  ownerId: string;
  entryNumber: string;
  entryDate: string;
  reference: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  sourceModule: JournalSourceModule;
  dimWarehouse: string;
  dimDepartment: string;
  dimStream: string;
  dimClientCode: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeamMember {
  id: string;
  ownerId: string;
  fullName: string;
  email: string;
  role: UserRole;
  assignedWarehouse: string;
  status: MemberStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'AUD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const locale = currency === 'AUD' ? 'en-AU' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatWeight(weightLbs: number, unit: WeightUnit = 'kg'): string {
  const safe = Number.isFinite(weightLbs) ? weightLbs : 0;
  if (unit === 'kg') {
    return `${(safe * 0.453592).toLocaleString('en-AU', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} kg`;
  }
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} lbs`;
}

export function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  return ts.toDate().toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function computeDaysPastDue(dueDateStr: string): number {
  if (!dueDateStr) return 0;
  const due = new Date(dueDateStr);
  if (Number.isNaN(due.getTime())) return 0;
  const today = new Date();
  const diffMs = today.getTime() - due.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function sanitizeCode(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function sanitizePrefix(raw: string, fallback: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function clampText(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}

export function clampNumber(val: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
