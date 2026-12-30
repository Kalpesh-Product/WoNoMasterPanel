// Hand-synced with HostPanel's server/config/workspaceModuleCatalog.ts
// (MODULE_GROUPS, BASIC_DEFAULT_IDS, PROFESSIONAL_DEFAULT_IDS). Only the
// pieces the module-wise analytics engine needs are ported here: static
// labels/sections for display, and which modules a plan unlocks by default.
// The deep per-permission sub-ids (org_tab_users, visitors_tab_daily, etc.)
// and custom-department handling are intentionally left out — they don't
// have analytics providers and aren't needed for this view.
const PLAN_ORDER = ["basic", "professional", "custom"];

// Days a host can still pay after planExpiryDate before the drop to Basic.
// Internal only: no screen or email mentions these days.
const PLAN_GRACE_DAYS = 3;

const MODULE_GROUPS = [
  {
    sectionId: "common-modules",
    sectionLabel: "Common Modules",
    items: [
      { id: "dashboard", label: "Dashboard" },
      { id: "customer-support", label: "Customer Support" },
      { id: "attendance", label: "Attendance" },
      { id: "tasks", label: "Tasks" },
      { id: "tickets", label: "Tickets" },
      { id: "leave-requests", label: "Leave Requests" },
      // Co-working does not get this — it has its own Co-working Management
      // module instead; kept in sync with HostPanel's workspaceModuleCatalog.ts.
      { id: "meeting-room-system", label: "Meeting Room Booking", verticals: ["meeting-rooms"] },
      { id: "printouts", label: "Printouts" },
      { id: "calendar", label: "Calendar" },
      { id: "cafe-orders", label: "Cafe Orders", verticals: ["cafe"] },
      { id: "hostel-booking", label: "Hostel Booking", verticals: ["hostel"] },
      { id: "room-booking", label: "Room Booking", verticals: ["co-living"] },
    ],
  },
  {
    sectionId: "extra-common-modules",
    sectionLabel: "Extra Common Modules",
    items: [
      { id: "assets", label: "Assets" },
      { id: "inventory", label: "Inventory" },
      { id: "finance-management", label: "Finance Management" },
      { id: "team-management", label: "Team Management" },
      { id: "reports", label: "Reports" },
    ],
  },
  {
    sectionId: "key-apps",
    sectionLabel: "Key Apps",
    items: [
      { id: "website-builder", label: "Website Builder" },
      { id: "wono-nomad", label: "Nomad Listings" },
      { id: "website-leads", label: "All Leads" },
      { id: "visitor-management", label: "Visitor Management" },
    ],
  },
  {
    sectionId: "founder-core-modules",
    sectionLabel: "Core Modules",
    items: [
      { id: "organization-management", label: "Organization Management" },
      { id: "access-grants", label: "Access Grants" },
      { id: "workspace-settings", label: "Unit Settings" },
      { id: "workspace-management", label: "Unit Management" },
      { id: "analytics", label: "Analytics" },
    ],
  },
  {
    sectionId: "department-accesses",
    sectionLabel: "Department Accesses",
    items: [
      {
        id: "hr-department",
        label: "HR Department",
        tabs: [
          { id: "employee-management", label: "Company Management" },
          { id: "hr-documents", label: "Documents" },
          { id: "recruitment", label: "Recruitment" },
          { id: "leave-request-processing", label: "Leave Request Processing" },
          { id: "attendance-review", label: "Attendance Review" },
          { id: "payroll-management", label: "Payroll Management" },
          { id: "exit-management", label: "Resignation Management" },
        ],
      },
      {
        id: "administration-department",
        label: "Administration Department",
        tabs: [
          // Tenant Companies: Professional+ for co-working workspaces.
          { id: "tenant-companies-admin", label: "Tenant Companies", verticals: ["co-working"] },
          // Bookings: only once a workspace has more than one vertical
          // selected — a single-vertical workspace already manages bookings
          // from within that vertical's own management page.
          { id: "bookings", label: "Bookings", requiresMultipleVerticals: true },
          { id: "visitors-management", label: "Visitors Management" },
          { id: "resource-management", label: "Resource Management", verticals: ["hostel", "co-living", "co-working"] },
          { id: "house-keeping", label: "House Keeping" },
          { id: "printout-management", label: "Printout Management" },
        ],
      },
      {
        id: "sales-department",
        label: "Sales Department",
        tabs: [
          { id: "leads-management", label: "Leads Management" },
          { id: "cafe-management", label: "Cafe Management", verticals: ["cafe"] },
          { id: "hostel-management", label: "Hostel Management", verticals: ["hostel"] },
          { id: "co-living-management", label: "Co-living Management", verticals: ["co-living"] },
          { id: "co-working-management", label: "Co-working Management", verticals: ["co-working"] },
          { id: "meeting-room-management", label: "Meeting Room Management", verticals: ["meeting-rooms"] },
          // Resource & Pricing remains the cross-vertical Sales view and is
          // only needed once a workspace spans more than one vertical.
          { id: "resource-pricing", label: "Resource & Pricing", requiresMultipleVerticals: true },
          { id: "virtual-office-sales", label: "Virtual Offices", verticals: ["co-working"] },
          { id: "sales-architecture", label: "Sales Architecture", requiresMultipleVerticals: true },
        ],
      },
      {
        id: "finance-department",
        label: "Finance Department",
        tabs: [
          { id: "finance-budget", label: "Finance & Budget" },
          { id: "billing-payments", label: "Billing & Payments" },
          { id: "accounting", label: "Accounting" },
          // Custom-plan-only finance add-ons — kept in sync with HostPanel's
          // workspaceModuleCatalog.ts finance-department tabs.
          { id: "landlord-payables", label: "Landlord Payables" },
          { id: "statutory-payments", label: "Statutory Payments" },
          { id: "cashflow", label: "Cashflow & Calendar" },
          { id: "vendors", label: "Vendors & Payables" },
          { id: "client-invoices", label: "Client Invoices" },
          { id: "insights", label: "Finance Insights" },
        ],
      },
      {
        id: "maintenance-department",
        label: "Maintenance Department",
        tabs: [
          { id: "maintenance-repair-logs", label: "Maintenance Repair Logs" },
          { id: "amc-maintenance-scheduler", label: "AMC Maintenance Scheduler" },
        ],
      },
      {
        id: "tech-department",
        label: "Tech Department",
        tabs: [
          { id: "tech-website-builder", label: "Website Builder" },
          { id: "website-leads", label: "Website Leads" },
          { id: "website-review", label: "Website Review" },
        ],
      },
      {
        id: "it-department",
        label: "IT Department",
        tabs: [{ id: "it-repair-logs", label: "IT Repair Logs" }],
      },
    ],
  },
];

const normalizePlan = (value = "") => {
  const plan = String(value || "").trim().toLowerCase();
  return PLAN_ORDER.includes(plan) ? plan : "basic";
};

// "INC PLAN" sets, hand-synced from HostPanel's workspaceModuleCatalog.ts —
// see that file for the full rationale. "All" -> Basic (and therefore every
// higher tier). "Professional" -> added on top of Basic here. "Custom" has no
// default set of its own; those modules are only ever unlocked per-workspace.
const BASIC_DEFAULT_IDS = new Set([
  "dashboard",
  "customer-support",
  "visitor-management",
  "wono-nomad",
  "website-builder",
  "website-leads",
  "website-review",
  "organization-management",
  "access-grants",
  "analytics",
]);

const PROFESSIONAL_DEFAULT_IDS = new Set([
  ...Array.from(BASIC_DEFAULT_IDS),
  // Basic has no department access — Tech Department's Website Builder is
  // Professional+.
  "tech-website-builder",
  "tickets",
  // NOT "meeting-room-system" — granted per-vertical now (getVerticalModuleIds),
  // not a flat Professional default. Kept in sync with HostPanel's.
  "printouts",
  // "printout-management" (Administration Department admin console) is a
  // separate id from "printouts" (common self-service module) so this list
  // can toggle them independently — kept in sync with HostPanel's.
  "printout-management",
  "calendar",
  "workspace-settings",
  "workspace-management",
  // Administration Department is a Professional default — kept in sync with
  // HostPanel's PROFESSIONAL_DEFAULT_IDS (workspaceModuleCatalog.ts).
  // NOT "tenant-companies-admin" — co-working vertical only.
  // NOT "resource-management" — hostel, co-living, or co-working vertical only.
  // NOT "bookings" — requires more than one vertical selected.
  "visitors-management",
  "house-keeping",
  "leads-management",
  "tenant-companies-sales",
  // NOT "virtual-office-sales" — co-working vertical only now.
  // NOT "resource-pricing" / "sales-architecture" — require more than one
  // vertical selected.
]);

const canPlanAccess = (plan = "basic", moduleId = "") => {
  const normalizedPlan = normalizePlan(plan);
  if (normalizedPlan === "custom" || normalizedPlan === "professional") {
    return PROFESSIONAL_DEFAULT_IDS.has(moduleId);
  }
  return BASIC_DEFAULT_IDS.has(moduleId);
};

const collectLeafModules = (items = []) => {
  const result = [];
  for (const item of items) {
    if (Array.isArray(item.tabs) && item.tabs.length) {
      result.push(...item.tabs);
    } else {
      result.push(item);
    }
  }
  return result;
};

const getDefaultEnabledModuleIdsForPlan = (selectedPlan = "basic") => {
  const normalizedPlan = normalizePlan(selectedPlan);
  const ids = new Set();
  for (const section of MODULE_GROUPS) {
    for (const module of collectLeafModules(section.items || [])) {
      if (canPlanAccess(normalizedPlan, module.id)) ids.add(module.id);
    }
  }
  return Array.from(ids);
};

// Mirrored from HostPanel's VERTICAL_KEY_BY_BUSINESS_TYPE /
// getWorkspaceVerticalKeys / getVerticalModuleIds (workspaceModuleCatalog.ts)
// — needed so every plan-upgrade path here (trial start, bonus trial, mark
// as paid, Stripe webhook) can grant a workspace's vertical modules (Cafe
// Management, Cafe Orders, etc.) on top of the plan's own defaults, instead
// of silently omitting them. getDefaultEnabledModuleIdsForPlan above never
// includes these — they're not plan defaults, they're vertical-gated.
const VERTICAL_KEY_BY_BUSINESS_TYPE = {
  "co-working": "co-working",
  "co-living": "co-living",
  hostels: "hostel",
  hostel: "hostel",
  workation: "workation",
  "meeting rooms": "meeting-rooms",
  cafe: "cafe",
};

const getWorkspaceVerticalKeys = (businessTypes = []) => {
  const keys = new Set();
  for (const businessType of Array.isArray(businessTypes) ? businessTypes : []) {
    const key = VERTICAL_KEY_BY_BUSINESS_TYPE[String(businessType || "").trim().toLowerCase()];
    if (key) keys.add(key);
  }
  return Array.from(keys);
};

// A module can be gated by specific named verticals ("verticals": [...]),
// by needing more than one vertical selected at all ("requiresMultipleVerticals"),
// or both — kept in sync with HostPanel's isVisibleForVerticals.
const isVisibleForVerticals = (module, verticalKeys = []) => {
  if (module.requiresMultipleVerticals && verticalKeys.length <= 1) return false;
  if (Array.isArray(module.verticals) && !module.verticals.some((key) => verticalKeys.includes(key))) return false;
  return true;
};

const getVerticalModuleIds = (verticalKeys = []) => {
  const ids = new Set();
  for (const section of MODULE_GROUPS) {
    for (const module of collectLeafModules(section.items || [])) {
      const isGated = Array.isArray(module.verticals) || Boolean(module.requiresMultipleVerticals);
      if (isGated && isVisibleForVerticals(module, verticalKeys)) {
        ids.add(module.id);
      }
    }
  }
  return Array.from(ids);
};

// Convenience used by the plan-upgrade paths: a plan's own default ids, plus
// whichever vertical modules this specific workspace's businessTypes unlock.
const getDefaultEnabledModuleIdsForWorkspace = (selectedPlan = "basic", businessTypes = []) => {
  const normalizedPlan = normalizePlan(selectedPlan);
  const planIds = getDefaultEnabledModuleIdsForPlan(normalizedPlan);
  const verticalIds = normalizedPlan === "basic"
    ? []
    : getVerticalModuleIds(getWorkspaceVerticalKeys(businessTypes));
  return Array.from(new Set([...planIds, ...verticalIds]));
};

// Hand-synced with HostPanel's getEffectiveEnabledModuleIds
// (workspaceModuleCatalog.ts). This is a *plan-change normalizer*: it resets a
// professional workspace to that plan's defaults + its vertical modules, and
// it deliberately withholds NEW vertical grants on Basic (they're a
// Professional+ perk). Those are the right semantics for signup / trial-start
// / plan-upgrade / backfill — but NOT for a standalone "edit verticals" save,
// where staff would silently lose manual module overrides. That flow uses the
// additive getVerticalModuleIds merge in hostUserControllers instead. Kept
// exported here so the two catalogs stay byte-for-byte aligned with HostPanel.
const getEffectiveEnabledModuleIds = ({
  selectedPlan = "basic",
  existingEnabledModuleIds = [],
  verticalKeys = [],
} = {}) => {
  const normalizedPlan = normalizePlan(selectedPlan);
  const defaultIds = getDefaultEnabledModuleIdsForPlan(normalizedPlan);
  const existingIds = Array.isArray(existingEnabledModuleIds)
    ? existingEnabledModuleIds.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  const verticalIds = getVerticalModuleIds(verticalKeys);
  const grantedVerticalIds =
    normalizedPlan === "basic"
      ? verticalIds.filter((id) => existingIds.includes(id))
      : verticalIds;
  if (normalizedPlan === "custom") {
    return Array.from(new Set([...defaultIds, ...existingIds, ...grantedVerticalIds]));
  }
  return Array.from(new Set([...defaultIds, ...grantedVerticalIds]));
};

const planAvailabilityFor = (moduleId) => {
  if (BASIC_DEFAULT_IDS.has(moduleId)) return "All Plans";
  if (PROFESSIONAL_DEFAULT_IDS.has(moduleId)) return "Professional +";
  return "Custom";
};

// Same "first match wins by section priority" rule as HostPanel's
// buildCatalogIndex — the department tabs above legitimately repeat ids that
// also appear as top-level items (e.g. website-leads), so an explicit
// priority order keeps each id's label/section resolving to its primary home
// instead of whichever section happened to iterate last.
const SECTION_PRIORITY = {
  "common-modules": 0,
  "extra-common-modules": 1,
  "key-apps": 2,
  "founder-core-modules": 3,
  "department-accesses": 4,
};

let cachedCatalogIndex = null;
const buildCatalogIndex = () => {
  if (cachedCatalogIndex) return cachedCatalogIndex;
  const index = new Map();
  // `order` is a running counter over the exact walk order below — i.e. the
  // real Host Panel sidebar flow: Common Modules, then Extra Common Modules,
  // then Key Apps, then Core Modules, then each department one by one (HR,
  // Administration, Sales, Finance, Maintenance, Tech, IT) in that order.
  // Sorting modules by `order` reproduces that flow directly, no separate
  // section-ordering step needed on the caller's side.
  let orderCounter = 0;
  const consider = (id, payload, priority) => {
    const order = orderCounter++;
    if (!id) return;
    const existing = index.get(id);
    if (!existing || priority < existing.priority) {
      index.set(id, { ...payload, priority, order });
    }
  };

  MODULE_GROUPS.forEach((section) => {
    const priority = SECTION_PRIORITY[section.sectionId] ?? 99;
    (section.items || []).forEach((item) => {
      if (Array.isArray(item.tabs) && item.tabs.length) {
        item.tabs.forEach((tab) => {
          consider(tab.id, { label: tab.label || tab.id, sectionLabel: item.label || section.sectionLabel }, priority);
        });
        return;
      }
      consider(item.id, { label: item.label || item.id, sectionLabel: section.sectionLabel }, priority);
    });
  });

  cachedCatalogIndex = index;
  return index;
};

// HostPanel names these differently from the catalog above (the first is not in
// it at all).
const HOST_PANEL_LABELS = {
  "tenant-companies-sales": { label: "Tenant Companies", sectionLabel: "Sales Department" },
  "room-booking": { label: "Co-living Room Booking", sectionLabel: "Common Modules" },
  "finance-budget": { label: "Expenses & Budget", sectionLabel: "Finance Department" },
};

// Modules a plan change switches on, grouped by category in sidebar order, for
// HostPanel's success screens. Empty for a renewal or a downgrade.
const getUnlockedModuleGroups = ({
  fromPlan,
  fromCustomModuleIds = [],
  plan,
  customModuleIds = [],
  businessTypes = [],
}) => {
  const idsFor = (planId, customIds) =>
    normalizePlan(planId) === "basic"
      ? [...BASIC_DEFAULT_IDS]
      : [
          ...PROFESSIONAL_DEFAULT_IDS,
          ...getVerticalModuleIds(getWorkspaceVerticalKeys(businessTypes)),
          ...(normalizePlan(planId) === "custom" ? customIds : []),
        ];
  const before = new Set(idsFor(fromPlan, fromCustomModuleIds));
  const catalog = buildCatalogIndex();
  const orderOf = (id) => catalog.get(id)?.order ?? catalog.get("sales-architecture").order;

  const groups = new Map();
  for (const id of [...new Set(idsFor(plan, customModuleIds))].sort((a, b) => orderOf(a) - orderOf(b))) {
    // Ids without a label are permissions, not modules.
    const entry = HOST_PANEL_LABELS[id] || catalog.get(id);
    if (before.has(id) || !entry) continue;
    if (!groups.has(entry.sectionLabel)) groups.set(entry.sectionLabel, []);
    groups.get(entry.sectionLabel).push(entry.label);
  }
  return [...groups].map(([section, modules]) => ({ section, modules }));
};

// Real modules/departments staff can actually price as Custom-plan add-ons —
// anything NOT already included free at Professional (PROFESSIONAL_DEFAULT_IDS)
// — derived straight from MODULE_GROUPS instead of staff typing ids by hand
// on the Plan Pricing settings page.
//
// A department's chargeable tabs are ALWAYS exposed BOTH ways at once, never
// either/or:
//   1. individually, as their own "module" entries — so a Custom workspace
//      that only wants e.g. 2 of HR Department's 7 tabs can be priced for
//      exactly those 2, and
//   2. (when there are 2+ chargeable tabs) ALSO as a "department" bundle
//      covering all of them at one discounted flat rate, for when a
//      workspace wants the whole department.
// computeCustomPlanMonthlyPrice (modulePricingService.js) already prefers
// the bundle price only when every one of its ids is selected, and falls
// back to summing individual module prices otherwise — this catalog just
// needs to offer both options for staff to price.
//
// A department already fully covered by Professional (e.g. Administration,
// Sales) has zero chargeable tabs and is excluded entirely; nothing
// already-free is ever priced.
const getPriceableCatalog = () => {
  const modules = [];
  const departments = [];

  for (const section of MODULE_GROUPS) {
    for (const item of section.items || []) {
      if (Array.isArray(item.tabs) && item.tabs.length) {
        const chargeableTabs = item.tabs.filter((tab) => !PROFESSIONAL_DEFAULT_IDS.has(tab.id));
        if (!chargeableTabs.length) continue;

        for (const tab of chargeableTabs) {
          modules.push({
            itemId: tab.id,
            label: `${item.label || item.id} — ${tab.label || tab.id}`,
            sectionLabel: section.sectionLabel,
          });
        }

        // A "bundle" of a single tab is just that module's own price, so
        // only offer the whole-department option once there's actually
        // something to bundle.
        if (chargeableTabs.length > 1) {
          departments.push({
            itemId: item.id,
            label: item.label || item.id,
            sectionLabel: section.sectionLabel,
            includesModuleIds: chargeableTabs.map((tab) => tab.id),
          });
        }
        continue;
      }

      if (!PROFESSIONAL_DEFAULT_IDS.has(item.id)) {
        modules.push({ itemId: item.id, label: item.label || item.id, sectionLabel: section.sectionLabel });
      }
    }
  }

  return { modules, departments };
};

module.exports = {
  PLAN_GRACE_DAYS,
  MODULE_GROUPS,
  normalizePlan,
  getDefaultEnabledModuleIdsForPlan,
  getWorkspaceVerticalKeys,
  getVerticalModuleIds,
  getDefaultEnabledModuleIdsForWorkspace,
  getEffectiveEnabledModuleIds,
  planAvailabilityFor,
  buildCatalogIndex,
  getUnlockedModuleGroups,
  getPriceableCatalog,
};
