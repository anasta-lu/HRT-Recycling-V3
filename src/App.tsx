import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  LayoutDashboard,
  Warehouse as WarehouseIcon,
  ClipboardList,
  ScanBarcode,
  Boxes,
  ShieldCheck,
  Store,
  Calculator,
  FileSpreadsheet,
  Receipt,
  BookOpen,
  Building2,
  Users,
  Link2,
  GraduationCap,
  Settings,
  LogOut,
  Menu,
  X,
  RefreshCw,
  Eye,
  Landmark,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  fetchAllWorkspaceData,
  fetchOrganization,
  seedAustraliaMultiWarehouseDemo,
  WorkspaceDataset,
} from './lib/erpService';
import {
  ErpModule,
  Organization,
  ROLE_ALLOWED_MODULES,
  USER_ROLES,
  UserRole,
} from './types/erp';
import { AuthGate } from './components/AuthGate';
import { BusinessOnboardingWizard } from './components/BusinessOnboardingWizard';
import { DashboardView } from './components/DashboardView';
import { WarehousesView } from './components/WarehousesView';
import { OrdersView } from './components/OrdersView';
import { ReceivingAuditView } from './components/ReceivingAuditView';
import { InventoryView } from './components/InventoryView';
import { SanitizationView } from './components/SanitizationView';
import { RemarketingView } from './components/RemarketingView';
import { SettlementsView } from './components/SettlementsView';
import { AccountsReceivableView } from './components/AccountsReceivableView';
import { AccountsPayableView } from './components/AccountsPayableView';
import { AccountingView } from './components/AccountingView';
import { ClientsPortalView } from './components/ClientsPortalView';
import { TeamRbacView } from './components/TeamRbacView';
import { IntegrationsExportView } from './components/IntegrationsExportView';
import { TrainingManualsView } from './components/TrainingManualsView';
import { SettingsView } from './components/SettingsView';
import { RadicalTgLogo } from './components/RadicalTgLogo';

const EMPTY_DATASET: WorkspaceDataset = {
  warehouses: [],
  clients: [],
  orders: [],
  assets: [],
  salesOrders: [],
  settlements: [],
  arInvoices: [],
  vendors: [],
  apBills: [],
  glAccounts: [],
  journalEntries: [],
  teamMembers: [],
};

type NavGroup = 'Operations' | 'Finance & ERP Handoff' | 'Administration & Enablement';

const NAV_ITEMS: {
  id: ErpModule;
  label: string;
  group: NavGroup;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Operations Dashboard', group: 'Operations', icon: LayoutDashboard },
  { id: 'clients', label: '1. Contracts, SLAs & Portal', group: 'Operations', icon: Building2 },
  { id: 'orders', label: '2. Sales, IN & OUT Orders', group: 'Operations', icon: ClipboardList },
  { id: 'receiving', label: '3. Dock Tare & Exceptions', group: 'Operations', icon: ScanBarcode },
  { id: 'inventory', label: '4. Stock & Mass-Balance', group: 'Operations', icon: Boxes },
  { id: 'sanitization', label: '5. Sanitization & COD', group: 'Operations', icon: ShieldCheck },
  { id: 'remarketing', label: '6. Remarketing & Downstream', group: 'Operations', icon: Store },
  { id: 'warehouses', label: 'Multi-Warehouse Ops', group: 'Operations', icon: WarehouseIcon },
  { id: 'settlements', label: '7. 6-Step Settlements', group: 'Finance & ERP Handoff', icon: Calculator },
  { id: 'ar', label: '8. AR Handoff & Customer RCTIs', group: 'Finance & ERP Handoff', icon: Receipt },
  { id: 'ap', label: '9. AP Accrual Handoff', group: 'Finance & ERP Handoff', icon: Landmark },
  { id: 'accounting', label: 'Oracle COA & Master Items', group: 'Finance & ERP Handoff', icon: BookOpen },
  { id: 'team', label: 'Team & RBAC Roles', group: 'Administration & Enablement', icon: Users },
  { id: 'integrations', label: 'API & Excel Hub', group: 'Administration & Enablement', icon: Link2 },
  { id: 'training', label: 'Training & SOP Manuals', group: 'Administration & Enablement', icon: GraduationCap },
  { id: 'settings', label: 'Organization Settings', group: 'Administration & Enablement', icon: Settings },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [activeModule, setActiveModule] = useState<ErpModule>('dashboard');
  const [previewRole, setPreviewRole] = useState<UserRole>('Admin');
  const [receivingOrderId, setReceivingOrderId] = useState<string | null>(null);

  const [organization, setOrganization] = useState<Organization | null>(null);
  const [dataset, setDataset] = useState<WorkspaceDataset>(EMPTY_DATASET);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspace = useCallback(async (uid: string, silent = false) => {
    if (!silent) setLoadingWorkspace(true);
    else setRefreshing(true);

    try {
      const org = await fetchOrganization(uid);
      setOrganization(org);
      if (org?.initialized) {
        const data = await fetchAllWorkspaceData(uid);
        setDataset(data);
      } else {
        setDataset(EMPTY_DATASET);
      }
    } finally {
      setLoadingWorkspace(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user?.uid) {
      loadWorkspace(user.uid, false);
    } else if (authReady && !user) {
      setOrganization(null);
      setDataset(EMPTY_DATASET);
    }
  }, [authReady, user, loadWorkspace]);

  const handleRefresh = useCallback(async () => {
    if (!user?.uid) return;
    await loadWorkspace(user.uid, true);
  }, [user, loadWorkspace]);

  const handleQuickSeed = async () => {
    if (!user?.uid || !organization || organization.sampleSeeded) return;
    setSeeding(true);
    try {
      await seedAustraliaMultiWarehouseDemo(user.uid, {
        facilityName: organization.facilityName,
        orderPrefix: organization.orderPrefix,
        assetPrefix: organization.assetPrefix,
        defaultRevSharePct: organization.defaultRevSharePct,
        defaultLogisticsFee: organization.defaultLogisticsFee,
      });
      await loadWorkspace(user.uid, true);
    } finally {
      setSeeding(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const allowedModules = useMemo(() => ROLE_ALLOWED_MODULES[previewRole], [previewRole]);

  const handleSelectPreviewRole = useCallback(
    (nextRole: UserRole) => {
      setPreviewRole(nextRole);
      const permitted = ROLE_ALLOWED_MODULES[nextRole];
      if (!permitted.includes(activeModule)) {
        setActiveModule('dashboard');
      }
    },
    [activeModule]
  );

  const navigateTo = useCallback(
    (mod: ErpModule) => {
      if (!allowedModules.includes(mod)) {
        setPreviewRole('Admin');
      }
      setActiveModule(mod);
      setMobileMenuOpen(false);
    },
    [allowedModules]
  );

  // Auth loading state
  if (!authReady || (user && loadingWorkspace && !organization)) {
    return (
      <div className="min-h-screen bg-[#FAF6FF] flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-[#E4DEE8] rounded-lg p-6 space-y-3">
          <RadicalTgLogo variant="light" size="sm" subtitle="Building What’s Next" />
          <div className="h-2.5 bg-[#E7DDF0] rounded w-3/4 animate-pulse" />
          <div className="h-2.5 bg-[#E7DDF0]/70 rounded w-1/2 animate-pulse" />
          <p className="text-xs text-[#5B5367] pt-1">Loading cloud workspace...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated sign-in gate
  if (!user) {
    return <AuthGate />;
  }

  // New SaaS Business Initialization Wizard
  if (!organization || !organization.initialized) {
    return (
      <BusinessOnboardingWizard
        uid={user.uid}
        userEmail={user.email || ''}
        onInitialized={() => loadWorkspace(user.uid, false)}
      />
    );
  }

  const visibleNavItems = NAV_ITEMS.filter((item) => allowedModules.includes(item.id));
  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];
  const groups: NavGroup[] = [
    'Operations',
    'Finance & ERP Handoff',
    'Administration & Enablement',
  ];

  return (
    <div className="min-h-screen bg-[#FAF6FF] flex">
      {/* Desktop Sidebar — Radical TG Deep Plum */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#2A1F38] text-[#E2D9EC] border-r border-[#3A2C4E] no-print">
        <div className="h-16 px-4 flex items-center border-b border-[#3A2C4E] shrink-0">
          <RadicalTgLogo variant="dark" size="sm" subtitle={organization.companyName} />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {groups.map((group) => {
            const groupItems = visibleNavItems.filter((i) => i.group === group);
            if (groupItems.length === 0) return null;
            return (
              <div key={group}>
                <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-[#B7A3DA]">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {groupItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeModule === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#4B3862] text-white font-semibold ring-1 ring-[#6E5799]'
                            : 'text-[#E2D9EC]/85 hover:bg-[#3A2C4E] hover:text-white'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F2994A]' : ''}`} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#3A2C4E] space-y-3 shrink-0">
          {/* Quick Role Preview Selector for Training & Customer Demos */}
          <div>
            <label
              htmlFor="sidebar-role-preview"
              className="block text-[10px] font-semibold uppercase tracking-wider text-[#B7A3DA] mb-1"
            >
              Demo / RBAC Role View
            </label>
            <select
              id="sidebar-role-preview"
              value={previewRole}
              onChange={(e) => handleSelectPreviewRole(e.target.value as UserRole)}
              className="w-full px-2.5 py-1.5 text-xs bg-[#3A2C4E] text-white border border-[#5E4B78] rounded-md focus:outline-none focus:border-[#B7A3DA]"
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs">
            <div className="font-medium text-white truncate">
              {user.displayName || 'Workspace Operator'}
            </div>
            <div className="text-[11px] text-[#B7A3DA] truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-[#E2D9EC] bg-[#3A2C4E] hover:bg-[#4B3862] hover:text-white rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#2A1F38]/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#2A1F38] text-[#E2D9EC] flex flex-col h-full z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#3A2C4E]">
              <RadicalTgLogo variant="dark" size="sm" subtitle={organization.companyName} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-[#B7A3DA] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-md ${
                      active ? 'bg-[#4B3862] text-white font-semibold' : 'text-[#E2D9EC]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F2994A]' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#3A2C4E]">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#E2D9EC] bg-[#3A2C4E] rounded-md"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar: Breadcrumb Left, Concise Actions Right */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E4DEE8] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#4A4256] hover:text-[#2A1F38]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-[#5B5367] font-medium truncate max-w-[160px] sm:max-w-[240px]">
                {organization.companyName}
              </span>
              <span className="text-[#CFC6D9]">/</span>
              <h1 className="font-display font-bold text-[#2A1F38] truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2A1F38] bg-white border border-[#CFC6D9] rounded-md hover:bg-[#FAF6FF] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Sync
            </button>
            {allowedModules.includes('integrations') && (
              <button
                type="button"
                onClick={() => navigateTo('integrations')}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2A1F38] bg-white border border-[#CFC6D9] rounded-md hover:bg-[#FAF6FF] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#36B9AC]" />
                Excel / API
              </button>
            )}
            {allowedModules.includes('receiving') && (
              <button
                type="button"
                onClick={() => navigateTo('receiving')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                Scan Asset
              </button>
            )}
          </div>
        </header>

        {/* Active RBAC Role Preview Banner */}
        {previewRole !== 'Admin' && (
          <div className="bg-[#4B3862] text-white px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
            <div className="flex items-center gap-2">
              <Eye className="w-3.5 h-3.5 text-[#F2994A] shrink-0" />
              <span>
                Previewing workspace as <strong>{previewRole}</strong> ({allowedModules.length}{' '}
                permitted modules visible).
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectPreviewRole('Admin')}
              className="px-2.5 py-1 text-xs font-semibold bg-[#E7DDF0] text-[#2A1F38] rounded hover:bg-white cursor-pointer whitespace-nowrap shrink-0"
            >
              Exit Role Preview
            </button>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardView
              organization={organization}
              warehouses={dataset.warehouses}
              clients={dataset.clients}
              orders={dataset.orders}
              assets={dataset.assets}
              salesOrders={dataset.salesOrders}
              settlements={dataset.settlements}
              arInvoices={dataset.arInvoices}
              apBills={dataset.apBills}
              onNavigate={navigateTo}
              onQuickSeed={handleQuickSeed}
              seeding={seeding}
            />
          )}

          {activeModule === 'warehouses' && (
            <WarehousesView
              uid={user.uid}
              organization={organization}
              warehouses={dataset.warehouses}
              orders={dataset.orders}
              assets={dataset.assets}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'orders' && (
            <OrdersView
              uid={user.uid}
              organization={organization}
              warehouses={dataset.warehouses}
              clients={dataset.clients}
              orders={dataset.orders}
              assets={dataset.assets}
              onRefresh={handleRefresh}
              onGoToClients={() => navigateTo('clients')}
              onGoToReceiving={(orderId) => {
                setReceivingOrderId(orderId);
                navigateTo('receiving');
              }}
            />
          )}

          {activeModule === 'receiving' && (
            <ReceivingAuditView
              uid={user.uid}
              organization={organization}
              warehouses={dataset.warehouses}
              clients={dataset.clients}
              orders={dataset.orders}
              assets={dataset.assets}
              initialOrderId={receivingOrderId}
              onRefresh={handleRefresh}
              onGoToOrders={() => navigateTo('orders')}
            />
          )}

          {activeModule === 'inventory' && (
            <InventoryView
              uid={user.uid}
              organization={organization}
              warehouses={dataset.warehouses}
              orders={dataset.orders}
              assets={dataset.assets}
              onRefresh={handleRefresh}
              onGoToReceiving={() => navigateTo('receiving')}
            />
          )}

          {activeModule === 'sanitization' && (
            <SanitizationView
              organization={organization}
              orders={dataset.orders}
              assets={dataset.assets}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'remarketing' && (
            <RemarketingView
              uid={user.uid}
              organization={organization}
              assets={dataset.assets}
              salesOrders={dataset.salesOrders}
              vendors={dataset.vendors}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'settlements' && (
            <SettlementsView
              uid={user.uid}
              organization={organization}
              clients={dataset.clients}
              orders={dataset.orders}
              assets={dataset.assets}
              settlements={dataset.settlements}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'ar' && (
            <AccountsReceivableView
              uid={user.uid}
              organization={organization}
              clients={dataset.clients}
              orders={dataset.orders}
              warehouses={dataset.warehouses}
              invoices={dataset.arInvoices}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'ap' && (
            <AccountsPayableView
              uid={user.uid}
              organization={organization}
              warehouses={dataset.warehouses}
              vendors={dataset.vendors}
              bills={dataset.apBills}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'accounting' && (
            <AccountingView
              uid={user.uid}
              organization={organization}
              warehouses={dataset.warehouses}
              clients={dataset.clients}
              glAccounts={dataset.glAccounts}
              journalEntries={dataset.journalEntries}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'clients' && (
            <ClientsPortalView
              uid={user.uid}
              organization={organization}
              clients={dataset.clients}
              orders={dataset.orders}
              assets={dataset.assets}
              settlements={dataset.settlements}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'team' && (
            <TeamRbacView
              uid={user.uid}
              organization={organization}
              teamMembers={dataset.teamMembers}
              warehouses={dataset.warehouses}
              activePreviewRole={previewRole}
              onSelectPreviewRole={handleSelectPreviewRole}
              onRefresh={handleRefresh}
            />
          )}

          {activeModule === 'integrations' && (
            <IntegrationsExportView organization={organization} dataset={dataset} />
          )}

          {activeModule === 'training' && (
            <TrainingManualsView organization={organization} onNavigate={navigateTo} />
          )}

          {activeModule === 'settings' && (
            <SettingsView
              uid={user.uid}
              organization={organization}
              onRefresh={handleRefresh}
            />
          )}
        </main>
      </div>
    </div>
  );
}
