import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ApBill,
  ArInvoice,
  Asset,
  CertificationType,
  Client,
  clampNumber,
  clampText,
  generateDocId,
  GlAccount,
  JournalEntry,
  Order,
  Organization,
  SalesOrder,
  sanitizeCode,
  sanitizePrefix,
  Settlement,
  TeamMember,
  Vendor,
  Warehouse,
} from '../types/erp';

const QUERY_LIMIT = 150;
const VALID_CERTS: CertificationType[] = [
  'AS/NZS 5377',
  'NTCRS',
  'R2v3',
  'e-Stewards',
  'NAID AAA',
  'ISO 14001',
  'ISO 27001',
  'HIPAA',
];

export interface WorkspaceDataset {
  warehouses: Warehouse[];
  clients: Client[];
  orders: Order[];
  assets: Asset[];
  salesOrders: SalesOrder[];
  settlements: Settlement[];
  arInvoices: ArInvoice[];
  vendors: Vendor[];
  apBills: ApBill[];
  glAccounts: GlAccount[];
  journalEntries: JournalEntry[];
  teamMembers: TeamMember[];
}

export async function fetchOrganization(uid: string): Promise<Organization | null> {
  const path = `organizations/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'organizations', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Organization, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createOrganization(
  uid: string,
  input: Omit<Organization, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `organizations/${uid}`;
  const validCerts = input.certifications
    .filter((c): c is CertificationType => VALID_CERTS.includes(c))
    .slice(0, 8);

  const payload = {
    ownerId: uid,
    companyName: clampText(input.companyName, 120) || 'My ITAD Enterprise',
    workspaceCode: sanitizeCode(input.workspaceCode, 'RTG-HQ', 20),
    facilityName: clampText(input.facilityName, 120) || 'Primary Processing Facility',
    facilityAddress: clampText(input.facilityAddress, 200),
    currency: input.currency,
    weightUnit: input.weightUnit,
    certifications: validCerts,
    orderPrefix: sanitizePrefix(input.orderPrefix, 'IN'),
    assetPrefix: sanitizePrefix(input.assetPrefix, 'RTG'),
    defaultRevSharePct: clampNumber(input.defaultRevSharePct, 0, 100),
    defaultLogisticsFee: clampNumber(input.defaultLogisticsFee, 0, 100000),
    defaultProcessingFee: clampNumber(input.defaultProcessingFee, 0, 10000),
    scrapRatePerUnit: clampNumber(input.scrapRatePerUnit, 0, 100),
    taxId: clampText(input.taxId || '', 40),
    taxRatePct: clampNumber(input.taxRatePct ?? (input.currency === 'AUD' ? 10 : 0), 0, 30),
    initialized: true,
    sampleSeeded: Boolean(input.sampleSeeded),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'organizations', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrganization(
  uid: string,
  updates: Partial<Omit<Organization, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `organizations/${uid}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (updates.companyName !== undefined) sanitized.companyName = clampText(updates.companyName, 120);
  if (updates.workspaceCode !== undefined)
    sanitized.workspaceCode = sanitizeCode(updates.workspaceCode, 'RTG-HQ', 20);
  if (updates.facilityName !== undefined) sanitized.facilityName = clampText(updates.facilityName, 120);
  if (updates.facilityAddress !== undefined)
    sanitized.facilityAddress = clampText(updates.facilityAddress, 200);
  if (updates.currency !== undefined) sanitized.currency = updates.currency;
  if (updates.weightUnit !== undefined) sanitized.weightUnit = updates.weightUnit;
  if (updates.certifications !== undefined) {
    sanitized.certifications = updates.certifications
      .filter((c): c is CertificationType => VALID_CERTS.includes(c))
      .slice(0, 8);
  }
  if (updates.orderPrefix !== undefined)
    sanitized.orderPrefix = sanitizePrefix(updates.orderPrefix, 'IN');
  if (updates.assetPrefix !== undefined)
    sanitized.assetPrefix = sanitizePrefix(updates.assetPrefix, 'RTG');
  if (updates.defaultRevSharePct !== undefined)
    sanitized.defaultRevSharePct = clampNumber(updates.defaultRevSharePct, 0, 100);
  if (updates.defaultLogisticsFee !== undefined)
    sanitized.defaultLogisticsFee = clampNumber(updates.defaultLogisticsFee, 0, 100000);
  if (updates.defaultProcessingFee !== undefined)
    sanitized.defaultProcessingFee = clampNumber(updates.defaultProcessingFee, 0, 10000);
  if (updates.scrapRatePerUnit !== undefined)
    sanitized.scrapRatePerUnit = clampNumber(updates.scrapRatePerUnit, 0, 100);
  if (updates.taxId !== undefined) sanitized.taxId = clampText(updates.taxId, 40);
  if (updates.taxRatePct !== undefined)
    sanitized.taxRatePct = clampNumber(updates.taxRatePct, 0, 30);
  if (updates.initialized !== undefined) sanitized.initialized = Boolean(updates.initialized);
  if (updates.sampleSeeded !== undefined) sanitized.sampleSeeded = Boolean(updates.sampleSeeded);

  try {
    await updateDoc(doc(db, 'organizations', uid), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllWorkspaceData(uid: string): Promise<WorkspaceDataset> {
  const loadCollection = async <T extends { id: string }>(colName: string): Promise<T[]> => {
    try {
      const q = query(
        collection(db, colName),
        where('ownerId', '==', uid),
        limit(QUERY_LIMIT)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const [
    warehouses,
    clients,
    orders,
    assets,
    salesOrders,
    settlements,
    arInvoices,
    vendors,
    apBills,
    glAccounts,
    journalEntries,
    teamMembers,
  ] = await Promise.all([
    loadCollection<Warehouse>('warehouses'),
    loadCollection<Client>('clients'),
    loadCollection<Order>('orders'),
    loadCollection<Asset>('assets'),
    loadCollection<SalesOrder>('salesOrders'),
    loadCollection<Settlement>('settlements'),
    loadCollection<ArInvoice>('arInvoices'),
    loadCollection<Vendor>('vendors'),
    loadCollection<ApBill>('apBills'),
    loadCollection<GlAccount>('glAccounts'),
    loadCollection<JournalEntry>('journalEntries'),
    loadCollection<TeamMember>('teamMembers'),
  ]);

  return {
    warehouses,
    clients,
    orders,
    assets,
    salesOrders,
    settlements,
    arInvoices,
    vendors,
    apBills,
    glAccounts,
    journalEntries,
    teamMembers,
  };
}

// ============================================================================
// Warehouses CRUD
// ============================================================================

export async function createWarehouse(
  uid: string,
  input: Omit<Warehouse, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('wh');
  const path = `warehouses/${id}`;
  const payload = {
    ownerId: uid,
    code: sanitizeCode(input.code, `WH-${id.slice(-3).toUpperCase()}`, 16),
    name: clampText(input.name, 120),
    city: clampText(input.city, 80),
    state: clampText(input.state, 40),
    address: clampText(input.address, 200),
    managerName: clampText(input.managerName, 100),
    capacityPallets: clampNumber(input.capacityPallets, 0, 100000),
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'warehouses', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWarehouse(
  id: string,
  updates: Partial<Omit<Warehouse, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `warehouses/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.code !== undefined) payload.code = sanitizeCode(updates.code, 'WH-01', 16);
  if (updates.name !== undefined) payload.name = clampText(updates.name, 120);
  if (updates.city !== undefined) payload.city = clampText(updates.city, 80);
  if (updates.state !== undefined) payload.state = clampText(updates.state, 40);
  if (updates.address !== undefined) payload.address = clampText(updates.address, 200);
  if (updates.managerName !== undefined) payload.managerName = clampText(updates.managerName, 100);
  if (updates.capacityPallets !== undefined)
    payload.capacityPallets = clampNumber(updates.capacityPallets, 0, 100000);
  if (updates.status !== undefined) payload.status = updates.status;

  try {
    await updateDoc(doc(db, 'warehouses', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Clients CRUD
// ============================================================================

export async function createClient(
  uid: string,
  input: Omit<Client, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('cli');
  const path = `clients/${id}`;
  const payload = {
    ownerId: uid,
    companyName: clampText(input.companyName, 120),
    accountCode: sanitizeCode(input.accountCode, `CLI-${id.slice(-4).toUpperCase()}`, 24),
    industry: clampText(input.industry, 80) || 'Enterprise',
    contactName: clampText(input.contactName, 100),
    contactEmail: clampText(input.contactEmail, 120),
    contactPhone: clampText(input.contactPhone, 40),
    billingCity: clampText(input.billingCity, 100),
    contractType: input.contractType,
    defaultRevSharePct: clampNumber(input.defaultRevSharePct, 0, 100),
    complianceStandard: input.complianceStandard,
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'clients', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ============================================================================
// Orders CRUD
// ============================================================================

export async function createOrder(
  uid: string,
  input: Omit<Order, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('ord');
  const path = `orders/${id}`;
  const payload = {
    ownerId: uid,
    orderNumber: sanitizeCode(input.orderNumber, `ORD-${Date.now().toString().slice(-4)}`, 32),
    clientId: input.clientId,
    clientName: clampText(input.clientName, 120),
    serviceType: input.serviceType,
    stage: input.stage,
    scheduledPickupDate: clampText(input.scheduledPickupDate, 32),
    facilityLocation: clampText(input.facilityLocation, 120),
    expectedUnitCount: clampNumber(input.expectedUnitCount, 0, 100000),
    receivedUnitCount: clampNumber(input.receivedUnitCount, 0, 100000),
    totalWeightLbs: clampNumber(input.totalWeightLbs, 0, 1000000),
    revenueSharePct: clampNumber(input.revenueSharePct, 0, 100),
    logisticsFee: clampNumber(input.logisticsFee, 0, 500000),
    processingFee: clampNumber(input.processingFee, 0, 500000),
    slaNotes: clampText(input.slaNotes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'orders', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrder(
  id: string,
  updates: Partial<
    Pick<
      Order,
      | 'serviceType'
      | 'scheduledPickupDate'
      | 'facilityLocation'
      | 'expectedUnitCount'
      | 'receivedUnitCount'
      | 'totalWeightLbs'
      | 'revenueSharePct'
      | 'logisticsFee'
      | 'processingFee'
      | 'slaNotes'
      | 'stage'
    >
  >
): Promise<void> {
  const path = `orders/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.stage !== undefined) payload.stage = updates.stage;
  if (updates.serviceType !== undefined) payload.serviceType = updates.serviceType;
  if (updates.scheduledPickupDate !== undefined)
    payload.scheduledPickupDate = clampText(updates.scheduledPickupDate, 32);
  if (updates.facilityLocation !== undefined)
    payload.facilityLocation = clampText(updates.facilityLocation, 120);
  if (updates.expectedUnitCount !== undefined)
    payload.expectedUnitCount = clampNumber(updates.expectedUnitCount, 0, 100000);
  if (updates.receivedUnitCount !== undefined)
    payload.receivedUnitCount = clampNumber(updates.receivedUnitCount, 0, 100000);
  if (updates.totalWeightLbs !== undefined)
    payload.totalWeightLbs = clampNumber(updates.totalWeightLbs, 0, 1000000);
  if (updates.revenueSharePct !== undefined)
    payload.revenueSharePct = clampNumber(updates.revenueSharePct, 0, 100);
  if (updates.logisticsFee !== undefined)
    payload.logisticsFee = clampNumber(updates.logisticsFee, 0, 500000);
  if (updates.processingFee !== undefined)
    payload.processingFee = clampNumber(updates.processingFee, 0, 500000);
  if (updates.slaNotes !== undefined) payload.slaNotes = clampText(updates.slaNotes, 500);

  try {
    await updateDoc(doc(db, 'orders', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Assets CRUD
// ============================================================================

export async function createAsset(
  uid: string,
  input: Omit<Asset, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('ast');
  const path = `assets/${id}`;
  const payload = {
    ownerId: uid,
    orderId: input.orderId,
    orderNumber: clampText(input.orderNumber, 32),
    clientId: input.clientId,
    clientName: clampText(input.clientName, 120),
    assetTag: sanitizeCode(input.assetTag, `RTG-${Date.now().toString().slice(-5)}`, 40),
    serialNumber: clampText(input.serialNumber, 64),
    category: input.category,
    manufacturer: clampText(input.manufacturer, 64),
    model: clampText(input.model, 100),
    specs: clampText(input.specs, 160),
    grade: input.grade,
    weightLbs: clampNumber(input.weightLbs, 0, 50000),
    warehouseCode: clampText(input.warehouseCode || '', 16),
    binLocation: clampText(input.binLocation, 32) || 'RCV-01',
    disposition: input.disposition,
    wipeMethod: input.wipeMethod,
    wipeTool: clampText(input.wipeTool, 64),
    wipeStatus: input.wipeStatus,
    certificateId: clampText(input.certificateId, 48),
    estimatedValue: clampNumber(input.estimatedValue, 0, 500000),
    soldPrice: clampNumber(input.soldPrice, 0, 500000),
    salesChannel: clampText(input.salesChannel, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'assets', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAsset(
  id: string,
  updates: Partial<
    Pick<
      Asset,
      | 'warehouseCode'
      | 'binLocation'
      | 'grade'
      | 'specs'
      | 'weightLbs'
      | 'estimatedValue'
      | 'disposition'
      | 'wipeMethod'
      | 'wipeTool'
      | 'wipeStatus'
      | 'certificateId'
      | 'soldPrice'
      | 'salesChannel'
    >
  >
): Promise<void> {
  const path = `assets/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (updates.warehouseCode !== undefined)
    payload.warehouseCode = clampText(updates.warehouseCode, 16);
  if (updates.binLocation !== undefined) payload.binLocation = clampText(updates.binLocation, 32);
  if (updates.grade !== undefined) payload.grade = updates.grade;
  if (updates.specs !== undefined) payload.specs = clampText(updates.specs, 160);
  if (updates.weightLbs !== undefined) payload.weightLbs = clampNumber(updates.weightLbs, 0, 50000);
  if (updates.estimatedValue !== undefined)
    payload.estimatedValue = clampNumber(updates.estimatedValue, 0, 500000);
  if (updates.disposition !== undefined) payload.disposition = updates.disposition;
  if (updates.wipeMethod !== undefined) payload.wipeMethod = updates.wipeMethod;
  if (updates.wipeTool !== undefined) payload.wipeTool = clampText(updates.wipeTool, 64);
  if (updates.wipeStatus !== undefined) payload.wipeStatus = updates.wipeStatus;
  if (updates.certificateId !== undefined)
    payload.certificateId = clampText(updates.certificateId, 48);
  if (updates.soldPrice !== undefined) payload.soldPrice = clampNumber(updates.soldPrice, 0, 500000);
  if (updates.salesChannel !== undefined) payload.salesChannel = clampText(updates.salesChannel, 64);

  try {
    await updateDoc(doc(db, 'assets', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAsset(id: string): Promise<void> {
  const path = `assets/${id}`;
  try {
    await deleteDoc(doc(db, 'assets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Sales Orders & Settlements CRUD
// ============================================================================

export async function createSalesOrder(
  uid: string,
  input: Omit<SalesOrder, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('so');
  const path = `salesOrders/${id}`;
  const salePrice = clampNumber(input.salePrice, 0, 500000);
  const channelFee = clampNumber(input.channelFee, 0, 100000);
  const netProceeds = clampNumber(salePrice - channelFee, -100000, 500000);

  const payload = {
    ownerId: uid,
    soNumber: sanitizeCode(input.soNumber, `SO-${Date.now().toString().slice(-4)}`, 32),
    assetId: input.assetId,
    assetTag: clampText(input.assetTag, 40),
    serialNumber: clampText(input.serialNumber, 64),
    itemSummary: clampText(input.itemSummary, 160),
    orderId: input.orderId,
    buyerName: clampText(input.buyerName, 120),
    channel: input.channel,
    salePrice,
    channelFee,
    netProceeds,
    fulfillmentStatus: input.fulfillmentStatus,
    trackingNumber: clampText(input.trackingNumber, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'salesOrders', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSalesOrder(
  id: string,
  updates: Partial<
    Pick<
      SalesOrder,
      'fulfillmentStatus' | 'trackingNumber' | 'buyerName' | 'channel' | 'salePrice' | 'channelFee' | 'netProceeds'
    >
  >
): Promise<void> {
  const path = `salesOrders/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.fulfillmentStatus !== undefined) payload.fulfillmentStatus = updates.fulfillmentStatus;
  if (updates.trackingNumber !== undefined)
    payload.trackingNumber = clampText(updates.trackingNumber, 64);
  if (updates.buyerName !== undefined) payload.buyerName = clampText(updates.buyerName, 120);
  if (updates.channel !== undefined) payload.channel = updates.channel;
  if (updates.salePrice !== undefined) payload.salePrice = clampNumber(updates.salePrice, 0, 500000);
  if (updates.channelFee !== undefined)
    payload.channelFee = clampNumber(updates.channelFee, 0, 100000);
  if (updates.netProceeds !== undefined)
    payload.netProceeds = clampNumber(updates.netProceeds, -100000, 500000);

  try {
    await updateDoc(doc(db, 'salesOrders', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createSettlement(
  uid: string,
  input: Omit<Settlement, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('stl');
  const path = `settlements/${id}`;
  const payload = {
    ownerId: uid,
    settlementNumber: sanitizeCode(input.settlementNumber, `STL-${Date.now().toString().slice(-4)}`, 32),
    orderId: input.orderId,
    orderNumber: clampText(input.orderNumber, 32),
    clientId: input.clientId,
    clientName: clampText(input.clientName, 120),
    grossResaleRevenue: clampNumber(input.grossResaleRevenue, 0, 10000000),
    scrapRecoveryValue: clampNumber(input.scrapRecoveryValue, 0, 10000000),
    logisticsDeduction: clampNumber(input.logisticsDeduction, 0, 1000000),
    processingDeduction: clampNumber(input.processingDeduction, 0, 1000000),
    erasureDeduction: clampNumber(input.erasureDeduction, 0, 1000000),
    clientSharePct: clampNumber(input.clientSharePct, 0, 100),
    netClientPayout: clampNumber(input.netClientPayout, -10000000, 10000000),
    status: input.status,
    notes: clampText(input.notes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'settlements', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSettlement(
  id: string,
  updates: Partial<
    Pick<
      Settlement,
      | 'grossResaleRevenue'
      | 'scrapRecoveryValue'
      | 'logisticsDeduction'
      | 'processingDeduction'
      | 'erasureDeduction'
      | 'clientSharePct'
      | 'netClientPayout'
      | 'status'
      | 'notes'
    >
  >
): Promise<void> {
  const path = `settlements/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.grossResaleRevenue !== undefined)
    payload.grossResaleRevenue = clampNumber(updates.grossResaleRevenue, 0, 10000000);
  if (updates.scrapRecoveryValue !== undefined)
    payload.scrapRecoveryValue = clampNumber(updates.scrapRecoveryValue, 0, 10000000);
  if (updates.logisticsDeduction !== undefined)
    payload.logisticsDeduction = clampNumber(updates.logisticsDeduction, 0, 1000000);
  if (updates.processingDeduction !== undefined)
    payload.processingDeduction = clampNumber(updates.processingDeduction, 0, 1000000);
  if (updates.erasureDeduction !== undefined)
    payload.erasureDeduction = clampNumber(updates.erasureDeduction, 0, 1000000);
  if (updates.clientSharePct !== undefined)
    payload.clientSharePct = clampNumber(updates.clientSharePct, 0, 100);
  if (updates.netClientPayout !== undefined)
    payload.netClientPayout = clampNumber(updates.netClientPayout, -10000000, 10000000);
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.notes !== undefined) payload.notes = clampText(updates.notes, 500);

  try {
    await updateDoc(doc(db, 'settlements', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// AR Invoices CRUD
// ============================================================================

export async function createArInvoice(
  uid: string,
  input: Omit<ArInvoice, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('inv');
  const path = `arInvoices/${id}`;
  const subtotal = clampNumber(input.subtotal, 0, 10000000);
  const taxPct = clampNumber(input.taxPct, 0, 30);
  const taxAmount = clampNumber(subtotal * (taxPct / 100), 0, 3000000);
  const totalAmount = clampNumber(subtotal + taxAmount, 0, 13000000);
  const amountPaid = clampNumber(input.amountPaid, 0, totalAmount);

  const payload = {
    ownerId: uid,
    invoiceNumber: sanitizeCode(input.invoiceNumber, `INV-${Date.now().toString().slice(-4)}`, 32),
    clientId: input.clientId,
    clientName: clampText(input.clientName, 120),
    orderNumber: clampText(input.orderNumber, 32),
    invoiceType: input.invoiceType,
    issueDate: clampText(input.issueDate, 32),
    dueDate: clampText(input.dueDate, 32),
    subtotal,
    taxPct,
    taxAmount,
    totalAmount,
    amountPaid,
    status: input.status,
    notes: clampText(input.notes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'arInvoices', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateArInvoice(
  id: string,
  updates: Partial<Pick<ArInvoice, 'amountPaid' | 'status' | 'dueDate' | 'notes'>>
): Promise<void> {
  const path = `arInvoices/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.amountPaid !== undefined)
    payload.amountPaid = clampNumber(updates.amountPaid, 0, 13000000);
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.dueDate !== undefined) payload.dueDate = clampText(updates.dueDate, 32);
  if (updates.notes !== undefined) payload.notes = clampText(updates.notes, 500);

  try {
    await updateDoc(doc(db, 'arInvoices', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// AP Vendors & Bills CRUD
// ============================================================================

export async function createVendor(
  uid: string,
  input: Omit<Vendor, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('vnd');
  const path = `vendors/${id}`;
  const payload = {
    ownerId: uid,
    vendorCode: sanitizeCode(input.vendorCode, `VND-${id.slice(-3).toUpperCase()}`, 24),
    companyName: clampText(input.companyName, 120),
    category: input.category,
    abnTaxId: clampText(input.abnTaxId, 40),
    contactName: clampText(input.contactName, 100),
    contactEmail: clampText(input.contactEmail, 120),
    cityState: clampText(input.cityState, 100),
    paymentTerms: input.paymentTerms,
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'vendors', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createApBill(
  uid: string,
  input: Omit<ApBill, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('bill');
  const path = `apBills/${id}`;
  const subtotal = clampNumber(input.subtotal, 0, 10000000);
  const taxPct = clampNumber(input.taxPct, 0, 30);
  const taxAmount = clampNumber(subtotal * (taxPct / 100), 0, 3000000);
  const totalAmount = clampNumber(subtotal + taxAmount, 0, 13000000);
  const amountPaid = clampNumber(input.amountPaid, 0, totalAmount);

  const payload = {
    ownerId: uid,
    billNumber: sanitizeCode(input.billNumber, `BILL-${Date.now().toString().slice(-4)}`, 32),
    vendorId: input.vendorId,
    vendorName: clampText(input.vendorName, 120),
    warehouseCode: clampText(input.warehouseCode, 16),
    category: input.category,
    issueDate: clampText(input.issueDate, 32),
    dueDate: clampText(input.dueDate, 32),
    subtotal,
    taxPct,
    taxAmount,
    totalAmount,
    amountPaid,
    status: input.status,
    notes: clampText(input.notes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'apBills', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateApBill(
  id: string,
  updates: Partial<Pick<ApBill, 'status' | 'amountPaid' | 'dueDate' | 'notes'>>
): Promise<void> {
  const path = `apBills/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.amountPaid !== undefined)
    payload.amountPaid = clampNumber(updates.amountPaid, 0, 13000000);
  if (updates.dueDate !== undefined) payload.dueDate = clampText(updates.dueDate, 32);
  if (updates.notes !== undefined) payload.notes = clampText(updates.notes, 500);

  try {
    await updateDoc(doc(db, 'apBills', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Flexible Dimensional Chart of Accounts & General Ledger CRUD
// ============================================================================

export async function createGlAccount(
  uid: string,
  input: Omit<GlAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('gla');
  const path = `glAccounts/${id}`;
  const payload = {
    ownerId: uid,
    accountCode: sanitizeCode(input.accountCode, `ACC-${id.slice(-3).toUpperCase()}`, 16),
    accountName: clampText(input.accountName, 100),
    accountType: input.accountType,
    normalBalance: input.normalBalance,
    taxCode: input.taxCode,
    description: clampText(input.description, 200),
    active: Boolean(input.active),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'glAccounts', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGlAccount(
  id: string,
  updates: Partial<Omit<GlAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `glAccounts/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.accountCode !== undefined)
    payload.accountCode = sanitizeCode(updates.accountCode, '1000', 16);
  if (updates.accountName !== undefined) payload.accountName = clampText(updates.accountName, 100);
  if (updates.accountType !== undefined) payload.accountType = updates.accountType;
  if (updates.normalBalance !== undefined) payload.normalBalance = updates.normalBalance;
  if (updates.taxCode !== undefined) payload.taxCode = updates.taxCode;
  if (updates.description !== undefined) payload.description = clampText(updates.description, 200);
  if (updates.active !== undefined) payload.active = Boolean(updates.active);

  try {
    await updateDoc(doc(db, 'glAccounts', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createJournalEntry(
  uid: string,
  input: Omit<JournalEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('je');
  const path = `journalEntries/${id}`;
  const payload = {
    ownerId: uid,
    entryNumber: sanitizeCode(input.entryNumber, `JE-${Date.now().toString().slice(-4)}`, 32),
    entryDate: clampText(input.entryDate, 32),
    reference: clampText(input.reference, 40),
    description: clampText(input.description, 200),
    debitAccount: clampText(input.debitAccount, 80),
    creditAccount: clampText(input.creditAccount, 80),
    amount: clampNumber(input.amount, 0.01, 100000000),
    sourceModule: input.sourceModule,
    dimWarehouse: clampText(input.dimWarehouse || 'CORP', 32),
    dimDepartment: clampText(input.dimDepartment || 'Finance & Admin', 64),
    dimStream: clampText(input.dimStream || 'Enterprise ITAD', 64),
    dimClientCode: clampText(input.dimClientCode || 'UNASSIGNED', 32),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'journalEntries', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ============================================================================
// Multi-User RBAC Team Members CRUD
// ============================================================================

export async function createTeamMember(
  uid: string,
  input: Omit<TeamMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateDocId('usr');
  const path = `teamMembers/${id}`;
  const payload = {
    ownerId: uid,
    fullName: clampText(input.fullName, 100),
    email: clampText(input.email, 120),
    role: input.role,
    assignedWarehouse: clampText(input.assignedWarehouse, 40),
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'teamMembers', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTeamMember(
  id: string,
  updates: Partial<Pick<TeamMember, 'fullName' | 'role' | 'assignedWarehouse' | 'status'>>
): Promise<void> {
  const path = `teamMembers/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.fullName !== undefined) payload.fullName = clampText(updates.fullName, 100);
  if (updates.role !== undefined) payload.role = updates.role;
  if (updates.assignedWarehouse !== undefined)
    payload.assignedWarehouse = clampText(updates.assignedWarehouse, 40);
  if (updates.status !== undefined) payload.status = updates.status;

  try {
    await updateDoc(doc(db, 'teamMembers', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeamMember(id: string): Promise<void> {
  const path = `teamMembers/${id}`;
  try {
    await deleteDoc(doc(db, 'teamMembers', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Randomized (±5% to ±10%) Australian Multi-Warehouse + Oracle Fusion COA Seeder
// ============================================================================

/**
 * Randomizes any numeric figure strictly within ±5% to ±10% of the baseline value
 * so realistic industry proportions are preserved without copying actual client transactions.
 */
function randomize5To10(base: number): number {
  const sign = Math.random() < 0.5 ? -1 : 1;
  const pct = 0.05 + Math.random() * 0.05; // 5.0% to 10.0%
  return Math.round(base * (1 + sign * pct) * 100) / 100;
}

function randomizeInt5To10(base: number): number {
  return Math.max(1, Math.round(randomize5To10(base)));
}

export async function clearWorkspaceRecordsForReset(uid: string): Promise<void> {
  const collectionsToClear = [
    'salesOrders',
    'settlements',
    'assets',
    'orders',
    'arInvoices',
    'apBills',
    'journalEntries',
    'clients',
    'vendors',
    'warehouses',
    'glAccounts',
    'teamMembers',
  ];

  for (const colName of collectionsToClear) {
    try {
      const q = query(collection(db, colName), where('ownerId', '==', uid), limit(QUERY_LIMIT));
      const snap = await getDocs(q);
      await Promise.allSettled(snap.docs.map((d) => deleteDoc(doc(db, colName, d.id))));
    } catch {
      // Ignore collections that cannot be deleted by non-admin rules
    }
  }
}

export async function seedAustraliaMultiWarehouseDemo(
  uid: string,
  org: Pick<
    Organization,
    'facilityName' | 'orderPrefix' | 'assetPrefix' | 'defaultRevSharePct' | 'defaultLogisticsFee'
  >
): Promise<void> {
  const astPrefix = sanitizePrefix(org.assetPrefix, 'EZY');

  // 1. Seed 4 Australian Multi-Warehouse Sites (Mapped to Oracle Segment 2 Cost Centers via SLA)
  await Promise.all([
    createWarehouse(uid, {
      code: 'NSW-WP1',
      name: 'Wetherill Park Recycling Hub (Cost Center 2100)',
      city: 'Wetherill Park',
      state: 'NSW',
      address: '42 Cowpasture Road, Wetherill Park NSW 2164',
      managerName: 'Liam Henderson',
      capacityPallets: 820,
      status: 'Active',
    }),
    createWarehouse(uid, {
      code: 'VIC-TRG',
      name: 'Truganina Recycling Plant (Cost Center 2200)',
      city: 'Truganina',
      state: 'VIC',
      address: '18 Foundation Road, Truganina VIC 3029',
      managerName: 'Chloe Nguyen',
      capacityPallets: 640,
      status: 'Active',
    }),
    createWarehouse(uid, {
      code: 'QLD-BRN',
      name: 'Berrinba Processing Depot (Cost Center 2300)',
      city: 'Berrinba',
      state: 'QLD',
      address: '31 Wayne Goss Drive, Berrinba QLD 4117',
      managerName: 'Jack Thompson',
      capacityPallets: 410,
      status: 'Active',
    }),
    createWarehouse(uid, {
      code: 'NSW-RTH',
      name: 'Rutherford Solar & Granulator Plant (Cost Center 2400)',
      city: 'Rutherford',
      state: 'NSW',
      address: '26 Racecourse Road, Rutherford NSW 2320',
      managerName: 'Samira Haddad',
      capacityPallets: 520,
      status: 'Active',
    }),
  ]);

  // 2. Seed Lean Oracle Fusion 6-Segment Chart of Accounts (5-Digit Natural Accounts — NOT legacy flat COA)
  await Promise.all([
    // Assets (1xxxx) — CVR-01: Must pair with Revenue Stream 000
    createGlAccount(uid, {
      accountCode: '11100',
      accountName: 'Cash & Operating Bank (AUD)',
      accountType: 'Asset',
      normalBalance: 'Debit',
      taxCode: 'BAS Excluded',
      description: 'Oracle Seg 3 Natural Account · Primary AUD operating bank account (CVR-01: Stream 000)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '12100',
      accountName: 'Accounts Receivable Control',
      accountType: 'Asset',
      normalBalance: 'Debit',
      taxCode: 'BAS Excluded',
      description: 'Oracle Receivables Subledger Control · NTCRS, Gate Fees, B2B & RCTI (CVR-01: Stream 000)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '13100',
      accountName: 'Inventory — E-Waste & Refined Commodities',
      accountType: 'Asset',
      normalBalance: 'Debit',
      taxCode: 'BAS Excluded',
      description: 'Fusion Inventory Org Control · PCB feedstock, copper granulate, ITAD stock (Stream 000)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '15100',
      accountName: 'Plant, Granulator & Fleet Equipment',
      accountType: 'Asset',
      normalBalance: 'Debit',
      taxCode: 'BAS Excluded',
      description: 'Fixed Assets · Copper granulators, shredders, forklifts & logistics trucks (Stream 000)',
      active: true,
    }),
    // Liabilities (2xxxx) — CVR-01: Must pair with Revenue Stream 000
    createGlAccount(uid, {
      accountCode: '21100',
      accountName: 'Accounts Payable Control',
      accountType: 'Liability',
      normalBalance: 'Credit',
      taxCode: 'BAS Excluded',
      description: 'Oracle Payables Subledger Control · Freight, downstream & plant hire vendors (Stream 000)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '22100',
      accountName: 'GST Clearing Account (ATO BAS)',
      accountType: 'Liability',
      normalBalance: 'Credit',
      taxCode: 'BAS Excluded',
      description: '10% Australian GST collected on income less input tax credits on expenses (Stream 000)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '23100',
      accountName: 'Payroll, Superannuation & Leave Provisions',
      accountType: 'Liability',
      normalBalance: 'Credit',
      taxCode: 'BAS Excluded',
      description: 'Accrued superannuation, PAYG withholding & annual leave liabilities (Stream 000)',
      active: true,
    }),
    // Equity (3xxxx) — CVR-01: Must pair with Revenue Stream 000
    createGlAccount(uid, {
      accountCode: '31100',
      accountName: 'Issued Share Capital & Retained Earnings',
      accountType: 'Equity',
      normalBalance: 'Credit',
      taxCode: 'BAS Excluded',
      description: 'Primary balancing equity & accumulated earnings for Entity 101 (Stream 000)',
      active: true,
    }),
    // Revenue (4xxxx) — Paired with Oracle Segment 4 Revenue Streams (101–501)
    createGlAccount(uid, {
      accountCode: '41100',
      accountName: 'NTCRS & IPR Co-Regulatory Revenue',
      accountType: 'Revenue',
      normalBalance: 'Credit',
      taxCode: 'GST 10%',
      description: 'Oracle Stream 101 · ANZRP, Ayonz, Leader & Ricoh IPR recycling scheme revenue',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '41200',
      accountName: 'E-Waste, Corporate & Solar Gate Fees',
      accountType: 'Revenue',
      normalBalance: 'Credit',
      taxCode: 'GST 10%',
      description: 'Oracle Stream 201 · ANZRP, Corporate, Council, Ricoh & Solar gate reception fees',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '41300',
      accountName: 'Refined Commodities & Scrap Offtake',
      accountType: 'Revenue',
      normalBalance: 'Credit',
      taxCode: 'GST 10%',
      description: 'Oracle Streams 301/305 · Granulated copper, steel, aluminium irony, cable & PCB offtake',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '41400',
      accountName: 'ITAD Processing & Hardware Remarketing',
      accountType: 'Revenue',
      normalBalance: 'Credit',
      taxCode: 'GST 10%',
      description: 'Oracle Stream 401 · Audited ITAD processing charges, compliance CODs & B2B hardware resale',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '41500',
      accountName: 'Inbound Freight & Cage Hire Revenue',
      accountType: 'Revenue',
      normalBalance: 'Credit',
      taxCode: 'GST 10%',
      description: 'Oracle Stream 501 · Billable inbound collection freight & resource cage hire services',
      active: true,
    }),
    // Direct Cost of Sales (5xxxx) — CVR-02: Plant Cost Centers 2100-2400 or Logistics 3100 only
    createGlAccount(uid, {
      accountCode: '51100',
      accountName: 'Direct Plant Labour, Casuals & Super',
      accountType: 'COGS',
      normalBalance: 'Debit',
      taxCode: 'BAS Excluded',
      description: 'Plant permanent/casual wages, labour hire, overtime, super & WorkCover (CVR-02: Plant CC)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '51200',
      accountName: 'Inbound, Outbound & Internal Freight COGS',
      accountType: 'COGS',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'Inter-warehouse linehaul, external collection haulage, fuel levy & tolls (CC 3100)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '51300',
      accountName: 'Plant Equipment, Forklift & Truck Hire',
      accountType: 'COGS',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'Forklift, truck, bin rental & mobile plant hire across NSW/VIC/QLD sites',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '51400',
      accountName: 'Plant Consumables, Packaging & Maintenance',
      accountType: 'COGS',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'Packaging, PPE, tools, diesel, cleaning & granulator repairs and maintenance',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '51500',
      accountName: 'Downstream Waste & Environmental Disposal',
      accountType: 'COGS',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'AS/NZS 5377 residual waste, battery treatment & environmental disposal levies',
      active: true,
    }),
    // Operating Expenses (6xxxx)
    createGlAccount(uid, {
      accountCode: '61100',
      accountName: 'Corporate Salaries, Recruitment & HR',
      accountType: 'Expense',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'Executive & admin payroll, superannuation, recruitment fees & staff amenities (CC 1000)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '61200',
      accountName: 'IT Subscriptions, ERP Software & Telecoms',
      accountType: 'Expense',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'ERP/Xero/Blancco memberships, cloud subscriptions, internet & telephone',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '61300',
      accountName: 'Compliance, Audits & Certifications',
      accountType: 'Expense',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'AS/NZS 5377, R2v3, NAID AAA & EPA licence compliance audit expenses (CC 4100)',
      active: true,
    }),
    createGlAccount(uid, {
      accountCode: '61400',
      accountName: 'Travel, Admin & Bank Charges',
      accountType: 'Expense',
      normalBalance: 'Debit',
      taxCode: 'GST 10%',
      description: 'Interstate site travel, merchant/bank fees & FX variance charges',
      active: true,
    }),
  ]);

  // 3. Seed 6 Real Australian Business Clients / Counterparties
  const [anzrpId, tekflowId, infrabuildId, ayonzId, leaderId, ricohId] = await Promise.all([
    createClient(uid, {
      companyName: 'Tech-Collect ANZRP',
      accountCode: 'ANZRP',
      industry: 'NTCRS Co-Regulatory Arrangement',
      contactName: 'Operations Coordinator',
      contactEmail: 'operations@techcollect.com.au',
      contactPhone: '+61 3 9000 4100',
      billingCity: 'Mulgrave, VIC',
      contractType: 'Fee-for-Service',
      defaultRevSharePct: 0,
      complianceStandard: 'Physical Shredding',
      status: 'Active',
    }),
    createClient(uid, {
      companyName: 'TEKFLOW Pty Limited',
      accountCode: 'TEKFLOW',
      industry: 'IT & NTCRS Outbound Recycling Partner',
      contactName: 'Customer Service',
      contactEmail: 'logistics@tekflow.com.au',
      contactPhone: '+61 2 9000 1800',
      billingCity: 'Parramatta, NSW',
      contractType: 'Hybrid ITAD',
      defaultRevSharePct: 65,
      complianceStandard: 'NIST 800-88 Purge',
      status: 'Active',
    }),
    createClient(uid, {
      companyName: 'InfraBuild Recycling',
      accountCode: 'INFRABUILD',
      industry: 'Metal Scrap & Aluminium Offtake (RCTI)',
      contactName: 'Scrap Trade Desk',
      contactEmail: 'recycling.desk@infrabuild.com',
      contactPhone: '+61 3 9000 7455',
      billingCity: 'Altona North, VIC',
      contractType: 'Revenue Share',
      defaultRevSharePct: 100,
      complianceStandard: 'Physical Shredding',
      status: 'Active',
    }),
    createClient(uid, {
      companyName: 'Ayonz Pty Ltd',
      accountCode: 'AYONZ',
      industry: 'Consumer Electronics & NTCRS IPR',
      contactName: 'Accounts Payable',
      contactEmail: 'compliance@ayonz.com.au',
      contactPhone: '+61 2 8004 2210',
      billingCity: 'Sydney, NSW',
      contractType: 'Enterprise SLA',
      defaultRevSharePct: 0,
      complianceStandard: 'Physical Shredding',
      status: 'Active',
    }),
    createClient(uid, {
      companyName: 'Leader Systems Pty Ltd',
      accountCode: 'LEADER',
      industry: 'IT Distribution & NTCRS IPR',
      contactName: 'Compliance Desk',
      contactEmail: 'ntcrs@leadersystems.com.au',
      contactPhone: '+61 8 8112 6000',
      billingCity: 'Adelaide, SA',
      contractType: 'Enterprise SLA',
      defaultRevSharePct: 0,
      complianceStandard: 'NIST 800-88 Clear',
      status: 'Active',
    }),
    createClient(uid, {
      companyName: 'Ricoh Australia Pty Ltd',
      accountCode: 'RICOH',
      industry: 'Enterprise Print & Managed ITAD',
      contactName: 'Sustainability Team',
      contactEmail: 'itad.au@ricoh.com.au',
      contactPhone: '+61 2 8977 1111',
      billingCity: 'Macquarie Park, NSW',
      contractType: 'Hybrid ITAD',
      defaultRevSharePct: 70,
      complianceStandard: 'NIST 800-88 Purge',
      status: 'Active',
    }),
  ]);

  // 4. Seed Randomized (±5–10%) Inbound (IN-*) and Outbound (OUT-*) Orders
  // Baseline Tech-Collect ANZRP: 22 items, Net 262 kg (577.6 lbs), Gross 371 kg
  const anzrpNetKg = randomize5To10(262.0);
  const anzrpNetLbs = Math.round(anzrpNetKg * 2.20462 * 10) / 10;
  const anzrpUnits = randomizeInt5To10(22);

  // Baseline TEKFLOW Outbound: 110 + 539 + 264 = 913 units (randomized ±5–10%)
  const tekFeedQty = randomizeInt5To10(110);
  const tekMfpQty = randomizeInt5To10(539);
  const tekPlasticQty = randomizeInt5To10(264);
  const tekTotalUnits = tekFeedQty + tekMfpQty + tekPlasticQty;

  // Baseline InfraBuild RCTI Weighbridge Docket: 2.360 Tonnes (randomized ±5–10%)
  const infraTonnes = Math.round(randomize5To10(2.36) * 1000) / 1000;
  const infraKg = Math.round(infraTonnes * 1000 * 10) / 10;
  const infraLbs = Math.round(infraKg * 2.20462 * 10) / 10;

  const so1Num = 'SO-17810';
  const so2Num = 'SO-17820';
  const so3Num = 'SO-17825';
  const so4Num = 'SO-17840';
  const so5Num = 'SO-17855';

  const inOrder1Num = 'IN-27418';
  const inOrder2Num = 'IN-27425';
  const inOrder3Num = 'IN-27431';
  const outOrder1Num = 'OUT-15290';
  const outOrder2Num = 'OUT-15308';

  const ricohUnits = randomizeInt5To10(48);
  const ayonzUnits = randomizeInt5To10(160);
  const anzrpProcFee = randomize5To10(100.9);
  const ricohLogFee = randomize5To10(420);
  const ricohProcFee = randomize5To10(1570.45);
  const ayonzLogFee = randomize5To10(680);
  const ayonzProcFee = randomize5To10(2150);

  // 4a. Seed 5 Originating Commercial Sales Orders (SO-*) that spawn IN-* and OUT-* orders
  await Promise.all([
    createOrder(uid, {
      orderNumber: so1Num,
      clientId: anzrpId,
      clientName: 'Tech-Collect ANZRP',
      serviceType: 'Fee-for-Service Recycling',
      stage: 'Sanitization',
      scheduledPickupDate: '2026-07-26',
      facilityLocation: 'VIC-TRG · 18 Foundation Road, Truganina VIC 3029',
      expectedUnitCount: anzrpUnits,
      receivedUnitCount: anzrpUnits,
      totalWeightLbs: anzrpNetLbs,
      revenueSharePct: 0,
      logisticsFee: 0,
      processingFee: anzrpProcFee,
      slaNotes:
        'SALES ORDER · NTCRS collection engagement converted to Inbound Order IN-27418 · PO# PO-VIC-44109 · Sales Rep: Daniel Mitchell.',
    }),
    createOrder(uid, {
      orderNumber: so2Num,
      clientId: ricohId,
      clientName: 'Ricoh Australia Pty Ltd',
      serviceType: 'ITAD Revenue Share',
      stage: 'Remarketing',
      scheduledPickupDate: '2026-07-22',
      facilityLocation: 'NSW-WP1 · 42 Cowpasture Road, Wetherill Park NSW 2164',
      expectedUnitCount: ricohUnits,
      receivedUnitCount: ricohUnits,
      totalWeightLbs: randomize5To10(1480),
      revenueSharePct: 70,
      logisticsFee: ricohLogFee,
      processingFee: ricohProcFee,
      slaNotes:
        'SALES ORDER · Enterprise ITAD refresh contract converted to Inbound Order IN-27425 · 70% client revenue share.',
    }),
    createOrder(uid, {
      orderNumber: so3Num,
      clientId: ayonzId,
      clientName: 'Ayonz Pty Ltd',
      serviceType: 'Fee-for-Service Recycling',
      stage: 'Receiving',
      scheduledPickupDate: '2026-07-28',
      facilityLocation: 'QLD-BRN · 31 Wayne Goss Drive, Berrinba QLD 4117',
      expectedUnitCount: ayonzUnits,
      receivedUnitCount: 0,
      totalWeightLbs: 0,
      revenueSharePct: 0,
      logisticsFee: ayonzLogFee,
      processingFee: ayonzProcFee,
      slaNotes:
        'SALES ORDER · NTCRS peripheral & TV recycling booking converted to Inbound Order IN-27431 (QLD-BRN).',
    }),
    createOrder(uid, {
      orderNumber: so4Num,
      clientId: tekflowId,
      clientName: 'TEKFLOW Pty Limited',
      serviceType: 'Fee-for-Service Recycling',
      stage: 'Remarketing',
      scheduledPickupDate: '2026-07-25',
      facilityLocation: 'QLD-BRN → NSW-WP1 (42 Cowpasture Rd, Wetherill Park NSW)',
      expectedUnitCount: tekTotalUnits,
      receivedUnitCount: tekTotalUnits,
      totalWeightLbs: randomize5To10(4850),
      revenueSharePct: 0,
      logisticsFee: 0,
      processingFee: 0,
      slaNotes:
        'SALES ORDER · Outbound NTCRS feed & MFP dispatch order converted to Outbound Order OUT-15290 · Net 15 terms.',
    }),
    createOrder(uid, {
      orderNumber: so5Num,
      clientId: infrabuildId,
      clientName: 'InfraBuild Recycling',
      serviceType: 'ITAD Revenue Share',
      stage: 'Settled',
      scheduledPickupDate: '2026-07-20',
      facilityLocation: 'VIC-TRG → Altona North VIC 3025 (Customer-Issued RCTI Offtake)',
      expectedUnitCount: 1,
      receivedUnitCount: 1,
      totalWeightLbs: infraLbs,
      revenueSharePct: 100,
      logisticsFee: 0,
      processingFee: 0,
      slaNotes:
        'SALES ORDER · Scrap aluminium offtake agreement converted to Outbound Order OUT-15308 · Buyer raises Customer-Issued RCTI & remits payment.',
    }),
  ]);

  // 4b. Seed 5 Operational Inbound (IN-*) and Outbound (OUT-*) Orders linked to parent SO-*
  const [inOrder1Id, inOrder2Id, inOrder3Id, outOrder1Id, outOrder2Id] = await Promise.all([
    createOrder(uid, {
      orderNumber: inOrder1Num,
      clientId: anzrpId,
      clientName: 'Tech-Collect ANZRP',
      serviceType: 'Fee-for-Service Recycling',
      stage: 'Sanitization',
      scheduledPickupDate: '2026-07-28',
      facilityLocation: 'VIC-TRG · 18 Foundation Road, Truganina VIC 3029',
      expectedUnitCount: anzrpUnits,
      receivedUnitCount: anzrpUnits,
      totalWeightLbs: anzrpNetLbs,
      revenueSharePct: 0,
      logisticsFee: 0,
      processingFee: anzrpProcFee,
      slaNotes:
        `[SO-REF: ${so1Num}] · INBOUND · PO# PO-VIC-44109 · BOL-000027418 · AS/NZS 5377:2013 & R2v3 Certificate of Destruction & Recycling required. Sales Rep: Daniel Mitchell.`,
    }),
    createOrder(uid, {
      orderNumber: inOrder2Num,
      clientId: ricohId,
      clientName: 'Ricoh Australia Pty Ltd',
      serviceType: 'ITAD Revenue Share',
      stage: 'Remarketing',
      scheduledPickupDate: '2026-07-24',
      facilityLocation: 'NSW-WP1 · 42 Cowpasture Road, Wetherill Park NSW 2164',
      expectedUnitCount: ricohUnits,
      receivedUnitCount: ricohUnits,
      totalWeightLbs: randomize5To10(1480),
      revenueSharePct: 70,
      logisticsFee: ricohLogFee,
      processingFee: ricohProcFee,
      slaNotes:
        `[SO-REF: ${so2Num}] · INBOUND · Corporate MFP & enterprise laptop refresh. NIST 800-88 Purge COD required per serial under AS/NZS 5377.`,
    }),
    createOrder(uid, {
      orderNumber: inOrder3Num,
      clientId: ayonzId,
      clientName: 'Ayonz Pty Ltd',
      serviceType: 'Fee-for-Service Recycling',
      stage: 'Receiving',
      scheduledPickupDate: '2026-07-30',
      facilityLocation: 'QLD-BRN · 31 Wayne Goss Drive, Berrinba QLD 4117',
      expectedUnitCount: ayonzUnits,
      receivedUnitCount: randomizeInt5To10(145),
      totalWeightLbs: randomize5To10(3620),
      revenueSharePct: 0,
      logisticsFee: ayonzLogFee,
      processingFee: ayonzProcFee,
      slaNotes: `[SO-REF: ${so3Num}] · INBOUND · NTCRS commercial TV & peripheral consolidation batch for QLD-BRN sorting.`,
    }),
    createOrder(uid, {
      orderNumber: outOrder1Num,
      clientId: tekflowId,
      clientName: 'TEKFLOW Pty Limited',
      serviceType: 'Fee-for-Service Recycling',
      stage: 'Remarketing',
      scheduledPickupDate: '2026-07-27',
      facilityLocation: 'QLD-BRN → NSW-WP1 (42 Cowpasture Rd, Wetherill Park NSW)',
      expectedUnitCount: tekTotalUnits,
      receivedUnitCount: tekTotalUnits,
      totalWeightLbs: randomize5To10(4850),
      revenueSharePct: 0,
      logisticsFee: 0,
      processingFee: 0,
      slaNotes: `[SO-REF: ${so4Num}] · OUTBOUND · BOL-000015290 · E-waste Processing Feed - NTCRS (${tekFeedQty}), Multi-Function Printer - Large - NTCRS (${tekMfpQty}), Plastic (${tekPlasticQty}). Net 15 terms.`,
    }),
    createOrder(uid, {
      orderNumber: outOrder2Num,
      clientId: infrabuildId,
      clientName: 'InfraBuild Recycling',
      serviceType: 'ITAD Revenue Share',
      stage: 'Settled',
      scheduledPickupDate: '2026-07-21',
      facilityLocation: 'VIC-TRG → Altona North VIC 3025 (Weighbridge RCTI)',
      expectedUnitCount: 1,
      receivedUnitCount: 1,
      totalWeightLbs: infraLbs,
      revenueSharePct: 100,
      logisticsFee: 0,
      processingFee: 0,
      slaNotes: `[SO-REF: ${so5Num}] · OUTBOUND · Scrap Purchase Customer-Issued RCTI Weighbridge Docket #WB-884120 · Vehicle AU84TR · AI - Aluminium Irony Net ${infraTonnes.toFixed(3)} Tonnes (${infraKg} kg).`,
    }),
  ]);

  // 5. Seed 8 Randomized (±5–10%) Serialized & Lot Commodity Assets across the 4 Sites
  // Matching Tech-Collect ANZRP Audit Report commodities + Outbound TEKFLOW/InfraBuild lots
  const [astPeripId, astDeskId, astMonId, astPrintId, astBatId, astRicohId, astTekId, astAlumId] =
    await Promise.all([
      createAsset(uid, {
        orderId: inOrder1Id,
        orderNumber: inOrder1Num,
        clientId: anzrpId,
        clientName: 'Tech-Collect ANZRP',
        assetTag: `${astPrefix}-50101`,
        serialNumber: 'LOT-ANZRP-PERIPH-07',
        category: 'Desktop',
        manufacturer: 'GRP-NTCRS · NTCRS Regulated E-Waste',
        model: '[MAT-NTCRS-COMP] NTCRS Computers & Peripherals (7 bins)',
        specs: 'GL 101.2200.41100.101.000.000 · UOM: kg · Resource bin (check tare)',
        grade: 'Scrap / Harvest',
        weightLbs: Math.round(randomize5To10(68.0) * 2.20462 * 10) / 10,
        warehouseCode: 'VIC-TRG',
        binLocation: 'TRG-NTCRS-02',
        disposition: 'Downstream Recycle',
        wipeMethod: 'Physical Shredding',
        wipeTool: 'Truganina Shredder Line 1',
        wipeStatus: 'Passed',
        certificateId: 'COD-AU-27418-A',
        estimatedValue: randomize5To10(20.4),
        soldPrice: 0,
        salesChannel: '',
      }),
      createAsset(uid, {
        orderId: inOrder1Id,
        orderNumber: inOrder1Num,
        clientId: anzrpId,
        clientName: 'Tech-Collect ANZRP',
        assetTag: `${astPrefix}-50102`,
        serialNumber: 'LOT-ANZRP-DESK-05',
        category: 'Desktop',
        manufacturer: 'GRP-NTCRS · NTCRS Regulated E-Waste',
        model: '[MAT-NTCRS-COMP] NTCRS Computers & Peripherals (5 bins)',
        specs: 'GL 101.2200.41100.101.000.000 · UOM: kg · Resource bin (check tare)',
        grade: 'Scrap / Harvest',
        weightLbs: Math.round(randomize5To10(63.0) * 2.20462 * 10) / 10,
        warehouseCode: 'VIC-TRG',
        binLocation: 'TRG-NTCRS-03',
        disposition: 'Downstream Recycle',
        wipeMethod: 'Physical Shredding',
        wipeTool: 'Truganina Shredder Line 1',
        wipeStatus: 'Passed',
        certificateId: 'COD-AU-27418-B',
        estimatedValue: randomize5To10(18.9),
        soldPrice: 0,
        salesChannel: '',
      }),
      createAsset(uid, {
        orderId: inOrder1Id,
        orderNumber: inOrder1Num,
        clientId: anzrpId,
        clientName: 'Tech-Collect ANZRP',
        assetTag: `${astPrefix}-50103`,
        serialNumber: 'LOT-ANZRP-MON-02',
        category: 'Monitor',
        manufacturer: 'GRP-NTCRS · NTCRS Regulated E-Waste',
        model: '[MAT-NTCRS-DISP] NTCRS Flatscreen Displays & TVs (2 bins)',
        specs: 'GL 101.2200.41100.101.000.000 · UOM: kg · Resource bin (check tare)',
        grade: 'Scrap / Harvest',
        weightLbs: Math.round(randomize5To10(35.0) * 2.20462 * 10) / 10,
        warehouseCode: 'VIC-TRG',
        binLocation: 'TRG-NTCRS-07',
        disposition: 'Downstream Recycle',
        wipeMethod: 'Physical Shredding',
        wipeTool: 'Truganina Shredder Line 1',
        wipeStatus: 'Passed',
        certificateId: 'COD-AU-27418-C',
        estimatedValue: randomize5To10(17.5),
        soldPrice: 0,
        salesChannel: '',
      }),
      createAsset(uid, {
        orderId: inOrder1Id,
        orderNumber: inOrder1Num,
        clientId: anzrpId,
        clientName: 'Tech-Collect ANZRP',
        assetTag: `${astPrefix}-50104`,
        serialNumber: 'LOT-ANZRP-PRT-02',
        category: 'Scrap Lot',
        manufacturer: 'GRP-NTCRS · NTCRS Regulated E-Waste',
        model: '[MAT-NTCRS-PRN] NTCRS Printers & Multi-Function Devices (2 lots)',
        specs: 'GL 101.2200.41100.101.000.000 · UOM: kg · Resource bin & loose',
        grade: 'Scrap / Harvest',
        weightLbs: Math.round(randomize5To10(58.0) * 2.20462 * 10) / 10,
        warehouseCode: 'VIC-TRG',
        binLocation: 'TRG-NTCRS-08',
        disposition: 'Downstream Recycle',
        wipeMethod: 'Physical Shredding',
        wipeTool: 'Truganina Shredder Line 1',
        wipeStatus: 'Passed',
        certificateId: 'COD-AU-27418-D',
        estimatedValue: randomize5To10(26.1),
        soldPrice: 0,
        salesChannel: '',
      }),
      createAsset(uid, {
        orderId: inOrder1Id,
        orderNumber: inOrder1Num,
        clientId: anzrpId,
        clientName: 'Tech-Collect ANZRP',
        assetTag: `${astPrefix}-50105`,
        serialNumber: 'LOT-ANZRP-BAT-01',
        category: 'Scrap Lot',
        manufacturer: 'GRP-HAZMAT · Hazardous & Battery Streams',
        model: '[MAT-HAZ-BATT] Segregated Lithium-Ion & Embedded Batteries',
        specs: 'GL 101.2200.51500.201.000.000 · UOM: kg · Fire-safe segregated drum',
        grade: 'Scrap / Harvest',
        weightLbs: Math.round(randomize5To10(2.0) * 2.20462 * 10) / 10,
        warehouseCode: 'VIC-TRG',
        binLocation: 'TRG-HAZ-01',
        disposition: 'Quarantine',
        wipeMethod: 'Physical Shredding',
        wipeTool: 'Pending Downstream Battery Stabilizer',
        wipeStatus: 'Pending',
        certificateId: '',
        estimatedValue: randomize5To10(3.6),
        soldPrice: 0,
        salesChannel: '',
      }),
      createAsset(uid, {
        orderId: inOrder2Id,
        orderNumber: inOrder2Num,
        clientId: ricohId,
        clientName: 'Ricoh Australia Pty Ltd',
        assetTag: `${astPrefix}-40112`,
        serialNumber: 'RIC-IMC4500-AU884',
        category: 'Laptop',
        manufacturer: 'GRP-ITAD · ITAD Remarketable Hardware',
        model: '[MAT-ITAD-LAP] Lenovo ThinkPad X1 Carbon Gen 11',
        specs: 'GL 101.2100.41400.401.000.000 · UOM: Units · Core i7 / 32GB / 1TB NVMe',
        grade: 'Grade A',
        weightLbs: 3.1,
        warehouseCode: 'NSW-WP1',
        binLocation: 'WP1-ITAD-A4',
        disposition: 'Listed',
        wipeMethod: 'NIST 800-88 Purge',
        wipeTool: 'Blancco Drive Eraser',
        wipeStatus: 'Passed',
        certificateId: 'COD-AU-27425-01',
        estimatedValue: randomize5To10(1340),
        soldPrice: 0,
        salesChannel: 'Direct B2B',
      }),
      createAsset(uid, {
        orderId: outOrder1Id,
        orderNumber: outOrder1Num,
        clientId: tekflowId,
        clientName: 'TEKFLOW Pty Limited',
        assetTag: `${astPrefix}-15290`,
        serialNumber: 'OUT-QLD-MFP-539',
        category: 'Scrap Lot',
        manufacturer: 'GRP-NTCRS · NTCRS Regulated E-Waste',
        model: `[MAT-NTCRS-PRN] NTCRS Printers & MFPs (${tekMfpQty} units)`,
        specs: `GL 101.2300.41100.101.000.000 · Transfer QLD-BRN to NSW-WP1 (+${tekFeedQty} Feed, ${tekPlasticQty} Plastic)`,
        grade: 'Grade C',
        weightLbs: randomize5To10(3120),
        warehouseCode: 'QLD-BRN',
        binLocation: 'BRN-OUT-04',
        disposition: 'In Stock',
        wipeMethod: 'NIST 800-88 Clear',
        wipeTool: 'Blancco Drive Eraser',
        wipeStatus: 'Passed',
        certificateId: 'COD-AU-15290-01',
        estimatedValue: randomize5To10(4250),
        soldPrice: 0,
        salesChannel: 'Direct B2B',
      }),
      createAsset(uid, {
        orderId: outOrder2Id,
        orderNumber: outOrder2Num,
        clientId: infrabuildId,
        clientName: 'InfraBuild Recycling',
        assetTag: `${astPrefix}-88412`,
        serialNumber: 'WB-884120-ALUM',
        category: 'Scrap Lot',
        manufacturer: 'GRP-METALS · Base & Ferrous Metals (Scrap Offtake)',
        model: `[MAT-MET-ALUM] Aluminium Irony & Clean Extrusion (${infraTonnes.toFixed(3)} T)`,
        specs: `GL 101.2200.41300.301.000.000 · Docket #WB-884120 · Vehicle AU84TR`,
        grade: 'Scrap / Harvest',
        weightLbs: infraLbs,
        warehouseCode: 'VIC-TRG',
        binLocation: 'TRG-BAY-09',
        disposition: 'Sold',
        wipeMethod: 'Not Applicable',
        wipeTool: 'Weighbridge Verified',
        wipeStatus: 'Not Required',
        certificateId: '',
        estimatedValue: randomize5To10(4680),
        soldPrice: randomize5To10(4820),
        salesChannel: 'Direct B2B',
      }),
    ]);

  // Suppress unused variable warnings for intermediate IDs used for clean referential clarity
  void astPeripId;
  void astDeskId;
  void astMonId;
  void astPrintId;
  void astBatId;
  void astRicohId;

  // 6. Seed 2 Outbound Sales Orders (TEKFLOW NTCRS Outbound + InfraBuild RCTI Weighbridge Scrap Sale)
  const infraSalePrice = randomize5To10(4820);
  const tekSalePrice = randomize5To10(3950);
  await Promise.all([
    createSalesOrder(uid, {
      soNumber: 'SO-17840',
      assetId: astTekId,
      assetTag: `${astPrefix}-15290`,
      serialNumber: 'OUT-QLD-MFP-539',
      itemSummary: `TEKFLOW Outbound NTCRS Feed (${tekFeedQty}), MFP Large (${tekMfpQty}) & Plastic (${tekPlasticQty})`,
      orderId: outOrder1Id,
      buyerName: 'TEKFLOW Pty Limited',
      channel: 'Direct B2B',
      salePrice: tekSalePrice,
      channelFee: 0,
      netProceeds: tekSalePrice,
      fulfillmentStatus: 'Shipped',
      trackingNumber: 'BOL-000015290',
    }),
    createSalesOrder(uid, {
      soNumber: 'SO-17855',
      assetId: astAlumId,
      assetTag: `${astPrefix}-88412`,
      serialNumber: 'WB-884120-ALUM',
      itemSummary: `AI - Aluminium Irony (${infraTonnes.toFixed(3)} T) — InfraBuild RCTI Weighbridge Offtake`,
      orderId: outOrder2Id,
      buyerName: 'InfraBuild Recycling',
      channel: 'Direct B2B',
      salePrice: infraSalePrice,
      channelFee: 0,
      netProceeds: infraSalePrice,
      fulfillmentStatus: 'Delivered',
      trackingNumber: 'WB-DOCKET-884120',
    }),
  ]);

  // 7. Seed 2 Randomized (±5–10%) Client Settlement Statements (Processed & Audit)
  const anzrpProcessingTotal = randomize5To10(100.9);
  const ricohGrossResale = randomize5To10(8450);
  const ricohLogistics = randomize5To10(420);
  const ricohProcessing = randomize5To10(1570.45);
  const ricohErasure = randomize5To10(360);
  const ricohPayout =
    Math.round(
      Math.max(0, ricohGrossResale - (ricohLogistics + ricohProcessing + ricohErasure)) * 0.7 * 100
    ) / 100;

  await Promise.all([
    createSettlement(uid, {
      settlementNumber: 'STL-27418',
      orderId: inOrder1Id,
      orderNumber: inOrder1Num,
      clientId: anzrpId,
      clientName: 'Tech-Collect ANZRP',
      grossResaleRevenue: 0,
      scrapRecoveryValue: 0,
      logisticsDeduction: 0,
      processingDeduction: anzrpProcessingTotal,
      erasureDeduction: 0,
      clientSharePct: 0,
      netClientPayout: -anzrpProcessingTotal,
      status: 'Approved',
      notes: `Processed & Audit Weight-Based Settlement · PO# PO-VIC-44109 · Net ${anzrpNetKg.toFixed(1)} kg across ${anzrpUnits} resource bins at Truganina VIC-TRG. Rates: Batteries $1.80/kg, Monitors $0.50/kg, Printers $0.45/kg, Non-NTCRS $0.40/kg, Peripherals/Desktops $0.30/kg (randomized ±5-10%).`,
    }),
    createSettlement(uid, {
      settlementNumber: 'STL-27425',
      orderId: inOrder2Id,
      orderNumber: inOrder2Num,
      clientId: ricohId,
      clientName: 'Ricoh Australia Pty Ltd',
      grossResaleRevenue: ricohGrossResale,
      scrapRecoveryValue: randomize5To10(185),
      logisticsDeduction: ricohLogistics,
      processingDeduction: ricohProcessing,
      erasureDeduction: ricohErasure,
      clientSharePct: 70,
      netClientPayout: ricohPayout,
      status: 'Pending Review',
      notes: 'Wetherill Park NSW-WP1 corporate ITAD lot settlement with NIST 800-88 Purge COD compliance.',
    }),
  ]);

  // 8. Seed Outbound AR Billing Handoffs + Customer-Issued RCTIs (10% AU GST)
  const invAnzrpSub = randomize5To10(83409.05 + 79962.58) / 4; // Monthly billing slice randomized ±5–10%
  const invAyonzSub = randomize5To10(46602.94) / 3;
  const invInfraSub = randomize5To10(17087.48);
  const invInfraTotal = Math.round(invInfraSub * 1.1 * 100) / 100;
  const invInfraPendingSub = randomize5To10(6420.0);
  const invLeaderSub = randomize5To10(23010.71) / 2;

  await Promise.all([
    createArInvoice(uid, {
      invoiceNumber: 'INV-17801',
      clientId: anzrpId,
      clientName: 'Tech-Collect ANZRP',
      orderNumber: inOrder1Num,
      invoiceType: 'Fee-for-Service',
      issueDate: '2026-07-28',
      dueDate: '2026-08-12',
      subtotal: Math.round(invAnzrpSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(invAnzrpSub * 0.1 * 100) / 100,
      totalAmount: Math.round(invAnzrpSub * 1.1 * 100) / 100,
      amountPaid: Math.round(invAnzrpSub * 1.1 * 100) / 100,
      status: 'Paid',
      notes: 'NTCRS ANZRP IPR & Gate Fee billing — VIC-TRG Truganina (Oracle 101.2200.41100.101.000.000) · [Finalized in Oracle Fusion: ORA-AR-91042].',
    }),
    createArInvoice(uid, {
      invoiceNumber: 'INV-17802',
      clientId: ayonzId,
      clientName: 'Ayonz Pty Ltd',
      orderNumber: inOrder3Num,
      invoiceType: 'Compliance Audit',
      issueDate: '2026-07-25',
      dueDate: '2026-08-09',
      subtotal: Math.round(invAyonzSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(invAyonzSub * 0.1 * 100) / 100,
      totalAmount: Math.round(invAyonzSub * 1.1 * 100) / 100,
      amountPaid: 0,
      status: 'Sent',
      notes: 'NTCRS IPR Co-Regulatory Recycling & AS/NZS 5377 compliance batch — QLD-BRN.',
    }),
    createArInvoice(uid, {
      invoiceNumber: 'RCTI-88412',
      clientId: infrabuildId,
      clientName: 'InfraBuild Recycling',
      orderNumber: outOrder2Num,
      invoiceType: 'Remarketing Sale',
      issueDate: '2026-07-21',
      dueDate: '2026-08-05',
      subtotal: Math.round(invInfraSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(invInfraSub * 0.1 * 100) / 100,
      totalAmount: invInfraTotal,
      amountPaid: invInfraTotal,
      status: 'Paid',
      notes: `[CUSTOMER_RCTI] Buyer-issued RCTI for Aluminium Irony & Steel Offtake (Docket #WB-884120) · [REMITTANCE_RECONCILED | Remittance: REM-IB-20260723 | BankDate: 2026-07-23 | Received: $${invInfraTotal.toFixed(2)} | Variance: $0.00 | Finalized in Oracle Fusion: ORA-CM-44102]`,
    }),
    createArInvoice(uid, {
      invoiceNumber: 'RCTI-88429',
      clientId: infrabuildId,
      clientName: 'InfraBuild Recycling',
      orderNumber: outOrder2Num,
      invoiceType: 'Remarketing Sale',
      issueDate: '2026-07-29',
      dueDate: '2026-08-13',
      subtotal: Math.round(invInfraPendingSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(invInfraPendingSub * 0.1 * 100) / 100,
      totalAmount: Math.round(invInfraPendingSub * 1.1 * 100) / 100,
      amountPaid: 0,
      status: 'Sent',
      notes: `[CUSTOMER_RCTI] Buyer-issued RCTI for Mixed Ferrous & Copper Cable Offtake (Docket #WB-884291) — awaiting customer EFT remittance advice for reconciliation.`,
    }),
    createArInvoice(uid, {
      invoiceNumber: 'INV-17809',
      clientId: leaderId,
      clientName: 'Leader Systems Pty Ltd',
      orderNumber: inOrder2Num,
      invoiceType: 'Logistics & Freight',
      issueDate: '2026-06-28',
      dueDate: '2026-07-13',
      subtotal: Math.round(invLeaderSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(invLeaderSub * 0.1 * 100) / 100,
      totalAmount: Math.round(invLeaderSub * 1.1 * 100) / 100,
      amountPaid: 0,
      status: 'Overdue',
      notes: 'NTCRS Leader IPR & Inbound Freight collection — NSW-WP1 Wetherill Park.',
    }),
  ]);

  // 9. Seed 3 AP Vendors & 4 Randomized (±5–10%) AP Cost Accruals
  const [vndFreightId, vndEquipId, vndWasteId] = await Promise.all([
    createVendor(uid, {
      vendorCode: 'VND-LINEHAUL',
      companyName: 'EastCoast Sealed Linehaul & Freight Pty Ltd',
      category: 'Freight & Logistics',
      abnTaxId: 'ABN 39 502 118 773',
      contactName: 'Hannah Brooks',
      contactEmail: 'accounts@eastcoastlinehaul.com.au',
      cityState: 'Wetherill Park, NSW',
      paymentTerms: 'Net 14',
      status: 'Active',
    }),
    createVendor(uid, {
      vendorCode: 'VND-PLTHIRE',
      companyName: 'Southern Forklift & Industrial Hire Pty Ltd',
      category: 'Facility & Utilities',
      abnTaxId: 'ABN 61 440 829 104',
      contactName: 'Shane Cooper',
      contactEmail: 'billing@southernforklifthire.com.au',
      cityState: 'Truganina, VIC',
      paymentTerms: 'Net 30',
      status: 'Active',
    }),
    createVendor(uid, {
      vendorCode: 'VND-ENVDISP',
      companyName: 'CleanCycle Residual & Battery Disposal Pty Ltd',
      category: 'Downstream Recycler',
      abnTaxId: 'ABN 72 184 990 412',
      contactName: 'Greg Wallace',
      contactEmail: 'invoices@cleancycledisposal.com.au',
      cityState: 'Berrinba, QLD',
      paymentTerms: 'Net 30',
      status: 'Active',
    }),
  ]);

  const billFreightSub = randomize5To10(15410 + 5277.64 + 2418.75);
  const billHireSub = randomize5To10(7729 + 3432 + 3403.64);
  const billDisposalSub = randomize5To10(3320.02 + 500);
  const billMaintSub = randomize5To10(11009.3 + 3549.75 + 3545.52);

  await Promise.all([
    createApBill(uid, {
      billNumber: 'BILL-2026-7101',
      vendorId: vndFreightId,
      vendorName: 'EastCoast Sealed Linehaul & Freight Pty Ltd',
      warehouseCode: 'NSW-WP1',
      category: 'Linehaul Freight',
      issueDate: '2026-07-18',
      dueDate: '2026-08-01',
      subtotal: Math.round(billFreightSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(billFreightSub * 0.1 * 100) / 100,
      totalAmount: Math.round(billFreightSub * 1.1 * 100) / 100,
      amountPaid: Math.round(billFreightSub * 1.1 * 100) / 100,
      status: 'Paid',
      notes: 'Internal interstate freight + inbound/outbound external haulage (Oracle CC 3100 · Nat 51200).',
    }),
    createApBill(uid, {
      billNumber: 'BILL-2026-7102',
      vendorId: vndEquipId,
      vendorName: 'Southern Forklift & Industrial Hire Pty Ltd',
      warehouseCode: 'VIC-TRG',
      category: 'Equipment',
      issueDate: '2026-07-22',
      dueDate: '2026-08-21',
      subtotal: Math.round(billHireSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(billHireSub * 0.1 * 100) / 100,
      totalAmount: Math.round(billHireSub * 1.1 * 100) / 100,
      amountPaid: 0,
      status: 'Approved',
      notes: 'Monthly forklift hire, truck hire & plant equipment hire across Truganina & Wetherill Park.',
    }),
    createApBill(uid, {
      billNumber: 'BILL-2026-7103',
      vendorId: vndWasteId,
      vendorName: 'CleanCycle Residual & Battery Disposal Pty Ltd',
      warehouseCode: 'QLD-BRN',
      category: 'Downstream Processing',
      issueDate: '2026-07-24',
      dueDate: '2026-08-23',
      subtotal: Math.round(billDisposalSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(billDisposalSub * 0.1 * 100) / 100,
      totalAmount: Math.round(billDisposalSub * 1.1 * 100) / 100,
      amountPaid: 0,
      status: 'Approved',
      notes: 'Environmental disposal levy & AS/NZS 5377 non-NTCRS residual waste processing.',
    }),
    createApBill(uid, {
      billNumber: 'BILL-2026-7104',
      vendorId: vndEquipId,
      vendorName: 'Southern Forklift & Industrial Hire Pty Ltd',
      warehouseCode: 'NSW-RTH',
      category: 'Warehouse Ops',
      issueDate: '2026-07-26',
      dueDate: '2026-08-25',
      subtotal: Math.round(billMaintSub * 100) / 100,
      taxPct: 10,
      taxAmount: Math.round(billMaintSub * 0.1 * 100) / 100,
      totalAmount: Math.round(billMaintSub * 1.1 * 100) / 100,
      amountPaid: 0,
      status: 'Draft',
      notes: 'Granulator consumables, cardboard packaging, cleaning & repairs at Rutherford & Wetherill Park.',
    }),
  ]);

  // 10. Seed 18 Balanced Oracle Fusion 6-Segment Dimensional Journal Entries
  // Randomized strictly within ±5% to ±10% of the FY2027 P&L proportions
  const revAnzrpIpr = randomize5To10(83409.05);
  const revAyonzLeaderIpr = randomize5To10(46602.94 + 23010.71);
  const revAnzrpGate = randomize5To10(79962.58);
  const revCorpCouncilGate = randomize5To10(70548.65 + 1576.75 + 1570.45 + 4417.6 + 40.0);
  const revGranCopper = randomize5To10(41574.0 + 9079.0);
  const revBaseMetals = randomize5To10(34777.3 + 17087.48 + 11591.0);
  const revItad = randomize5To10(1690.75 + 127.0 + 33.07);
  const revFreightCage = randomize5To10(28610.32 + 3593.88);

  const cogsLabourWp = randomize5To10(155466.74 + 1498.79 + 3578.27);
  const cogsLabourTrg = randomize5To10(113027.6 + 52595.24);
  const cogsSuperWorkcover = randomize5To10(26835.78 + 10002.7);
  const cogsFreight = randomize5To10(15410.0 + 5277.64 + 2418.75 + 465.0 + 21.82);
  const cogsEquipHire = randomize5To10(7729.0 + 3432.0 + 3403.64 + 720.0);
  const cogsConsumables = randomize5To10(11009.3 + 6001.84 + 3549.75 + 3545.52 + 1244.34 + 674.88 + 181.24 + 83.64);
  const cogsDisposal = randomize5To10(3320.02 + 500.0);

  const opexHrRecruit = randomize5To10(21840.0 + 3499.99 + 1884.79 + 4528.08 + 249.77);
  const opexSubsIt = randomize5To10(37403.31 + 99.0);
  const opexComplianceTravel = randomize5To10(2550.0 + 9251.0 + 10.0 + 12.59 + 0.43);

  await Promise.all([
    // Balance Sheet Opening Capital (CVR-01: Stream 000)
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0001',
      entryDate: '2026-07-01',
      reference: 'OPEN-CAP',
      description: 'Opening working capital — Entity 101 Ezy Recycling Pty Ltd (CVR-01 compliant)',
      debitAccount: '11100 · Cash & Operating Bank (AUD)',
      creditAccount: '31100 · Issued Share Capital & Retained Earnings',
      amount: randomize5To10(320000),
      sourceModule: 'Manual',
      dimWarehouse: 'CORP',
      dimDepartment: '1000 · Corporate & Executive HQ',
      dimStream: '000 · Balance Sheet / Unallocated',
      dimClientCode: '000-NONE',
    }),
    // Revenue Journals (Oracle Seg 3: 41100–41500, Seg 4: 101–501)
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0002',
      entryDate: '2026-07-28',
      reference: 'INV-17801',
      description: 'ANZRP NTCRS IPR co-regulatory recycling revenue (randomized ±5–10%)',
      debitAccount: '11100 · Cash & Operating Bank (AUD)',
      creditAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
      amount: revAnzrpIpr,
      sourceModule: 'AR',
      dimWarehouse: 'VIC-TRG',
      dimDepartment: '2200 · Truganina Recycling Plant (VIC)',
      dimStream: '101 · NTCRS & Co-Regulatory IPR',
      dimClientCode: 'ANZRP',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0003',
      entryDate: '2026-07-26',
      reference: 'INV-17802',
      description: 'Ayonz & Leader Systems NTCRS IPR scheme revenue (randomized ±5–10%)',
      debitAccount: '12100 · Accounts Receivable Control',
      creditAccount: '41100 · NTCRS & IPR Co-Regulatory Revenue',
      amount: revAyonzLeaderIpr,
      sourceModule: 'AR',
      dimWarehouse: 'QLD-BRN',
      dimDepartment: '2300 · Berrinba Processing Depot (QLD)',
      dimStream: '101 · NTCRS & Co-Regulatory IPR',
      dimClientCode: 'AYONZ',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0004',
      entryDate: '2026-07-27',
      reference: 'IN-27418',
      description: 'ANZRP gate reception fees across Truganina VIC intake (randomized ±5–10%)',
      debitAccount: '11100 · Cash & Operating Bank (AUD)',
      creditAccount: '41200 · E-Waste, Corporate & Solar Gate Fees',
      amount: revAnzrpGate,
      sourceModule: 'AR',
      dimWarehouse: 'VIC-TRG',
      dimDepartment: '2200 · Truganina Recycling Plant (VIC)',
      dimStream: '201 · E-Waste & Corporate Gate Fees',
      dimClientCode: 'ANZRP',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0005',
      entryDate: '2026-07-24',
      reference: 'IN-27425',
      description: 'Corporate, Ricoh, Council & Solar gate fees at Wetherill Park & Rutherford (randomized ±5–10%)',
      debitAccount: '12100 · Accounts Receivable Control',
      creditAccount: '41200 · E-Waste, Corporate & Solar Gate Fees',
      amount: revCorpCouncilGate,
      sourceModule: 'AR',
      dimWarehouse: 'NSW-WP1',
      dimDepartment: '2100 · Wetherill Park Recycling Plant (NSW)',
      dimStream: '201 · E-Waste & Corporate Gate Fees',
      dimClientCode: 'RICOH',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0006',
      entryDate: '2026-07-22',
      reference: 'IC-REF-204',
      description: 'Granulator Copper & Copper offtake transfer to Ezy Refining Pty Ltd (IC-102)',
      debitAccount: '12100 · Accounts Receivable Control',
      creditAccount: '41300 · Refined Commodities & Scrap Offtake',
      amount: revGranCopper,
      sourceModule: 'AR',
      dimWarehouse: 'NSW-RTH',
      dimDepartment: '2400 · Rutherford Solar & Granulator (NSW)',
      dimStream: '305 · Precious & Granulated Copper',
      dimClientCode: 'IC-102',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0007',
      entryDate: '2026-07-21',
      reference: 'RCTI-88412',
      description: 'Steel, Aluminium Irony & Cable scrap offtake — InfraBuild Recycling RCTI',
      debitAccount: '11100 · Cash & Operating Bank (AUD)',
      creditAccount: '41300 · Refined Commodities & Scrap Offtake',
      amount: revBaseMetals,
      sourceModule: 'AR',
      dimWarehouse: 'VIC-TRG',
      dimDepartment: '2200 · Truganina Recycling Plant (VIC)',
      dimStream: '301 · Base Metals (Steel/Alum/Cable)',
      dimClientCode: 'INFRABUILD',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0008',
      entryDate: '2026-07-25',
      reference: 'STL-27425',
      description: 'Charged ITAD processing, hardware resale & AS/NZS 5377 COD certificates',
      debitAccount: '12100 · Accounts Receivable Control',
      creditAccount: '41400 · ITAD Processing & Hardware Remarketing',
      amount: revItad,
      sourceModule: 'Settlement',
      dimWarehouse: 'NSW-WP1',
      dimDepartment: '5100 · Commercial & Remarketing Sales',
      dimStream: '401 · ITAD & Hardware Remarketing',
      dimClientCode: 'RICOH',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0009',
      entryDate: '2026-07-23',
      reference: 'INV-17809',
      description: 'Billable inbound freight collections & resource cage hire revenue',
      debitAccount: '11100 · Cash & Operating Bank (AUD)',
      creditAccount: '41500 · Inbound Freight & Cage Hire Revenue',
      amount: revFreightCage,
      sourceModule: 'AR',
      dimWarehouse: 'NSW-WP1',
      dimDepartment: '3100 · Logistics & Fleet Operations',
      dimStream: '501 · Inbound Freight & Cage Hire',
      dimClientCode: 'LEADER',
    }),
    // Direct Cost of Sales Journals (Oracle Seg 3: 51100–51500 — CVR-02 compliant: Plant/Logistics CCs)
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0010',
      entryDate: '2026-07-25',
      reference: 'PAY-2027-01',
      description: 'Direct permanent plant labour, overtime & allowances — Wetherill Park NSW-WP1',
      debitAccount: '51100 · Direct Plant Labour, Casuals & Super',
      creditAccount: '11100 · Cash & Operating Bank (AUD)',
      amount: cogsLabourWp,
      sourceModule: 'Manual',
      dimWarehouse: 'NSW-WP1',
      dimDepartment: '2100 · Wetherill Park Recycling Plant (NSW)',
      dimStream: '101 · NTCRS & Co-Regulatory IPR',
      dimClientCode: '000-NONE',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0011',
      entryDate: '2026-07-25',
      reference: 'PAY-2027-02',
      description: 'Casual plant labour & agency labour hire — Truganina VIC-TRG & Berrinba QLD-BRN',
      debitAccount: '51100 · Direct Plant Labour, Casuals & Super',
      creditAccount: '11100 · Cash & Operating Bank (AUD)',
      amount: cogsLabourTrg,
      sourceModule: 'Manual',
      dimWarehouse: 'VIC-TRG',
      dimDepartment: '2200 · Truganina Recycling Plant (VIC)',
      dimStream: '201 · E-Waste & Corporate Gate Fees',
      dimClientCode: '000-NONE',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0012',
      entryDate: '2026-07-27',
      reference: 'SUP-2027-01',
      description: 'Direct plant superannuation & WorkCover insurance accrual',
      debitAccount: '51100 · Direct Plant Labour, Casuals & Super',
      creditAccount: '23100 · Payroll, Superannuation & Leave Provisions',
      amount: cogsSuperWorkcover,
      sourceModule: 'Manual',
      dimWarehouse: 'NSW-WP1',
      dimDepartment: '2100 · Wetherill Park Recycling Plant (NSW)',
      dimStream: '101 · NTCRS & Co-Regulatory IPR',
      dimClientCode: '000-NONE',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0013',
      entryDate: '2026-07-18',
      reference: 'BILL-2026-7101',
      description: 'Internal linehaul & external inbound/outbound freight COGS (CC 3100)',
      debitAccount: '51200 · Inbound, Outbound & Internal Freight COGS',
      creditAccount: '11100 · Cash & Operating Bank (AUD)',
      amount: cogsFreight,
      sourceModule: 'AP',
      dimWarehouse: 'NSW-WP1',
      dimDepartment: '3100 · Logistics & Fleet Operations',
      dimStream: '501 · Inbound Freight & Cage Hire',
      dimClientCode: 'TEKFLOW',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0014',
      entryDate: '2026-07-22',
      reference: 'BILL-2026-7102',
      description: 'Truck hire, forklift hire, bin rental & mobile plant hire COGS',
      debitAccount: '51300 · Plant Equipment, Forklift & Truck Hire',
      creditAccount: '21100 · Accounts Payable Control',
      amount: cogsEquipHire,
      sourceModule: 'AP',
      dimWarehouse: 'VIC-TRG',
      dimDepartment: '2200 · Truganina Recycling Plant (VIC)',
      dimStream: '301 · Base Metals (Steel/Alum/Cable)',
      dimClientCode: '000-NONE',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0015',
      entryDate: '2026-07-26',
      reference: 'BILL-2026-7104',
      description: 'Plant consumables, packaging, cleaning, diesel, PPE & granulator maintenance',
      debitAccount: '51400 · Plant Consumables, Packaging & Maintenance',
      creditAccount: '21100 · Accounts Payable Control',
      amount: cogsConsumables,
      sourceModule: 'AP',
      dimWarehouse: 'NSW-RTH',
      dimDepartment: '2400 · Rutherford Solar & Granulator (NSW)',
      dimStream: '305 · Precious & Granulated Copper',
      dimClientCode: '000-NONE',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0016',
      entryDate: '2026-07-24',
      reference: 'BILL-2026-7103',
      description: 'Environmental disposal fees & AS/NZS 5377 non-NTCRS residual waste',
      debitAccount: '51500 · Downstream Waste & Environmental Disposal',
      creditAccount: '21100 · Accounts Payable Control',
      amount: cogsDisposal,
      sourceModule: 'AP',
      dimWarehouse: 'QLD-BRN',
      dimDepartment: '2300 · Berrinba Processing Depot (QLD)',
      dimStream: '201 · E-Waste & Corporate Gate Fees',
      dimClientCode: '000-NONE',
    }),
    // Operating Expenses (Oracle Seg 3: 61100–61400)
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0017',
      entryDate: '2026-07-27',
      reference: 'OPEX-HR-01',
      description: 'Corporate admin salaries, recruitment fees, super clearing & staff amenities',
      debitAccount: '61100 · Corporate Salaries, Recruitment & HR',
      creditAccount: '11100 · Cash & Operating Bank (AUD)',
      amount: opexHrRecruit,
      sourceModule: 'Manual',
      dimWarehouse: 'CORP',
      dimDepartment: '1000 · Corporate & Executive HQ',
      dimStream: '900 · Corporate & Shared Overhead',
      dimClientCode: '000-NONE',
    }),
    createJournalEntry(uid, {
      entryNumber: 'JE-2027-0018',
      entryDate: '2026-07-27',
      reference: 'OPEX-IT-01',
      description: 'ERP/Xero memberships, software subscriptions, compliance & interstate travel',
      debitAccount: '61200 · IT Subscriptions, ERP Software & Telecoms',
      creditAccount: '11100 · Cash & Operating Bank (AUD)',
      amount: Math.round((opexSubsIt + opexComplianceTravel) * 100) / 100,
      sourceModule: 'Manual',
      dimWarehouse: 'CORP',
      dimDepartment: '4100 · Compliance & Erasure Lab',
      dimStream: '900 · Corporate & Shared Overhead',
      dimClientCode: '000-NONE',
    }),
  ]);

  // 11. Seed 5 RBAC Team Members
  await Promise.all([
    createTeamMember(uid, {
      fullName: 'Rachel Bennett',
      email: 'r.bennett@ezyrecycling.com.au',
      role: 'Compliance Officer',
      assignedWarehouse: 'VIC-TRG',
      status: 'Active',
    }),
    createTeamMember(uid, {
      fullName: 'Daniel Mitchell',
      email: 'd.mitchell@ezyrecycling.com.au',
      role: 'Sales Rep',
      assignedWarehouse: 'ALL',
      status: 'Active',
    }),
    createTeamMember(uid, {
      fullName: 'Liam Henderson',
      email: 'l.henderson@ezyrecycling.com.au',
      role: 'Operations Manager',
      assignedWarehouse: 'NSW-WP1',
      status: 'Active',
    }),
    createTeamMember(uid, {
      fullName: 'Chloe Nguyen',
      email: 'c.nguyen@ezyrecycling.com.au',
      role: 'Warehouse Tech',
      assignedWarehouse: 'QLD-BRN',
      status: 'Active',
    }),
    createTeamMember(uid, {
      fullName: 'Priya Patel',
      email: 'p.patel@ezyrecycling.com.au',
      role: 'Finance',
      assignedWarehouse: 'ALL',
      status: 'Active',
    }),
  ]);

  await updateOrganization(uid, { sampleSeeded: true });
}

export async function resetAndSeedOracleEzyDemo(uid: string): Promise<void> {
  await clearWorkspaceRecordsForReset(uid);
  await updateOrganization(uid, {
    companyName: 'Ezy Recycling Pty Limited',
    workspaceCode: 'EZY-AU',
    facilityName: 'NSW-WP1 · Wetherill Park Recycling Hub',
    facilityAddress: 'Level 8, 120 Pacific Highway, North Sydney NSW 2060, Australia',
    currency: 'AUD',
    weightUnit: 'kg',
    certifications: ['AS/NZS 5377', 'R2v3', 'NTCRS', 'NAID AAA', 'ISO 14001', 'ISO 27001'],
    orderPrefix: 'SO',
    assetPrefix: 'EZY',
    defaultRevSharePct: 70,
    defaultLogisticsFee: 420,
    defaultProcessingFee: 15,
    scrapRatePerUnit: 0.45,
    taxId: 'ABN 53 000 419 820',
    taxRatePct: 10,
    sampleSeeded: false,
  });

  await seedAustraliaMultiWarehouseDemo(uid, {
    facilityName: 'NSW-WP1 · Wetherill Park Recycling Hub',
    orderPrefix: 'SO',
    assetPrefix: 'EZY',
    defaultRevSharePct: 70,
    defaultLogisticsFee: 420,
  });
}

