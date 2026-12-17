import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  Phone,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { supabase } from "./lib/supabase";
import {
  ACTIVE_OUTREACH_STATUSES,
  ALLOWED_STATUSES,
  CLOSED_STATUSES,
  INTEREST_TAGS,
  PRIORITY_TAGS,
  getLeadTags,
  hasPublicEmail,
  isUrl,
  shortStatus,
  todayStr,
} from "./lib/constants";
import LoginPage from "./components/LoginPage";
import SearchableSelect from "./components/SearchableSelect";
import MultiCheckboxSelect from "./components/MultiCheckboxSelect";
import LeadDrawer from "./components/LeadDrawer";
import DownloadModal from "./components/DownloadModal";
import ExcludedModal from "./components/ExcludedModal";

const SEARCH_FIELDS = [
  "record_id",
  "organisation_id",
  "company_name",
  "official_website",
  "contact_person_name",
  "official_email",
  "city",
  "primary_category",
  "secondary_category",
  "preferred_sectors",
  "investment_interest_areas",
  "activity_evidence",
  "additional_remarks",
  "marketing_owner",
  "marketing_notes",
];

const CONTACT_TYPE_OPTIONS = [
  { value: "email", label: "Email" },
  { value: "no_email", label: "No Email" },
  { value: "contact_us", label: "Contact Us" },
  { value: "website", label: "Only Website" },
];

function matchesContactTypes(r, types) {
  if (!types || types.length === 0) return true;
  const emailOk = hasPublicEmail(r.official_email);
  const contactUrl =
    (r.contact_page_url || "").startsWith("http") ||
    (r.email_source_url || "").startsWith("http");
  const websiteOk = isUrl(r.official_website);

  return types.some((t) => {
    if (t === "email") return emailOk;
    if (t === "no_email") return !emailOk;
    if (t === "contact_us") return contactUrl;
    if (t === "website") return !emailOk && !contactUrl && websiteOk;
    return false;
  });
}

function filterLeads(rows, filters) {
  const q = (filters.q || "").trim().toLowerCase();
  const today = todayStr();

  return rows.filter((r) => {
    if (q && !SEARCH_FIELDS.some((f) => String(r[f] || "").toLowerCase().includes(q))) {
      return false;
    }
    if (filters.country && (r.country || "") !== filters.country) return false;
    if (filters.category && (r.primary_category || "") !== filters.category) return false;
    if (filters.tags?.length > 0 && !getLeadTags(r).some((t) => filters.tags.includes(t))) return false;
    if (filters.status && (r.outreach_status || "") !== filters.status) return false;
    if (filters.verification && (r.verification_status || "") !== filters.verification) return false;
    if (filters.owner && (r.marketing_owner || "") !== filters.owner) return false;
    if (!matchesContactTypes(r, filters.contactTypes)) return false;

    const nf = (r.next_follow_up_date || "").trim();
    const st = r.outreach_status || "";
    if (filters.reminder === "overdue") {
      if (!nf || nf >= today || CLOSED_STATUSES.has(st)) return false;
    } else if (filters.reminder === "due_today") {
      if (nf !== today || CLOSED_STATUSES.has(st)) return false;
    } else if (filters.reminder === "upcoming") {
      if (!nf || nf <= today || CLOSED_STATUSES.has(st)) return false;
    }
    return true;
  });
}

function FollowupBadge({ lead, today }) {
  const dt = lead.next_follow_up_date;
  if (!dt) return <span className="muted-dash">No reminder</span>;
  if (CLOSED_STATUSES.has(lead.outreach_status)) {
    return <span className="badge badge-neutral">{dt}</span>;
  }
  if (dt < today) return <span className="badge badge-danger">Overdue · {dt}</span>;
  if (dt === today) return <span className="badge badge-warning">Today · {dt}</span>;
  return <span className="badge badge-info">{dt}</span>;
}

export default function App() {
  const [authState, setAuthState] = useState("checking"); // "checking" | "guest" | "auth"
  const [loading, setLoading] = useState(true);
  const [allLeads, setAllLeads] = useState([]);
  const [excluded, setExcluded] = useState([]);
  const [toast, setToast] = useState("");

  const [filters, setFilters] = useState({
    q: "",
    country: "",
    category: "",
    tags: [],
    status: "",
    verification: "",
    owner: "",
    contactTypes: [],
    reminder: "",
    sort: "record_id",
    order: "asc",
  });
  const [groupByInterest, setGroupByInterest] = useState(false);
  const [uniqueFirmsOnly, setUniqueFirmsOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [drawerLogs, setDrawerLogs] = useState([]);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [excludedOpen, setExcludedOpen] = useState(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [leadsRes, excludedRes] = await Promise.all([
        supabase.from("leads").select("*").limit(2000),
        supabase
          .from("excluded_firms")
          .select("*")
          .order("country", { ascending: true })
          .order("organisation_name", { ascending: true })
          .limit(1000),
      ]);
      if (leadsRes.error) throw leadsRes.error;
      if (excludedRes.error) throw excludedRes.error;
      setAllLeads(leadsRes.data || []);
      setExcluded(excludedRes.data || []);
    } catch {
      showToast("Could not load leads. Please refresh.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.authenticated) {
          setAuthState("auth");
          loadData();
        } else {
          setAuthState("guest");
          setLoading(false);
        }
      })
      .catch(() => {
        setAuthState("guest");
        setLoading(false);
      });
  }, [loadData]);

  const today = todayStr();

  const meta = useMemo(() => {
    const orgs = new Set();
    const byStatus = {};
    const countryMap = {};
    const categories = new Set();
    const verifications = new Set();
    const owners = new Set();
    const tagCounts = {};
    let contactReady = 0;
    let overdue = 0;
    let dueToday = 0;
    let upcoming = 0;

    for (const r of allLeads) {
      if (r.organisation_id) orgs.add(r.organisation_id);
      const st = r.outreach_status || "Ready for Outreach";
      byStatus[st] = (byStatus[st] || 0) + 1;
      if (r.country) countryMap[r.country] = (countryMap[r.country] || 0) + 1;
      if (r.primary_category) categories.add(r.primary_category);
      if (r.verification_status) verifications.add(r.verification_status);
      if (r.marketing_owner?.trim()) owners.add(r.marketing_owner.trim());
      if (hasPublicEmail(r.official_email)) contactReady++;
      for (const t of getLeadTags(r)) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      }

      const nf = (r.next_follow_up_date || "").trim();
      if (nf && !CLOSED_STATUSES.has(st)) {
        if (nf < today) overdue++;
        else if (nf === today) dueToday++;
        else upcoming++;
      }
    }

    return {
      total: allLeads.length,
      organisations: orgs.size,
      contactReady,
      overdue,
      dueToday,
      upcoming,
      byStatus,
      countries: Object.keys(countryMap)
        .sort()
        .map((c) => ({ country: c, count: countryMap[c] })),
      categories: Array.from(categories).sort(),
      verifications: Array.from(verifications).sort(),
      owners: Array.from(owners).sort(),
      tagCounts,
    };
  }, [allLeads, today]);

  const firmContactCounts = useMemo(() => {
    const counts = {};
    for (const r of allLeads) {
      const key = r.organisation_id || r.record_id;
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [allLeads]);

  const visibleLeads = useMemo(() => {
    const filtered = filterLeads(allLeads, filters);
    let list = filtered;
    if (uniqueFirmsOnly) {
      const byOrg = new Map();
      const rank = (r) =>
        (r.contact_priority === "Primary" ? 0 : 1) * 10 + (hasPublicEmail(r.official_email) ? 0 : 1);
      for (const r of filtered) {
        const key = r.organisation_id || r.record_id;
        const prev = byOrg.get(key);
        if (!prev || rank(r) < rank(prev)) {
          byOrg.set(key, r);
        }
      }
      list = Array.from(byOrg.values());
    }

    const { sort, order } = filters;
    const dir = order === "desc" ? -1 : 1;

    return [...list].sort((a, b) => {
      if (sort === "next_follow_up_date") {
        const ad = (a.next_follow_up_date || "").trim();
        const bd = (b.next_follow_up_date || "").trim();
        if (!ad && !bd) return (a.record_id || "").localeCompare(b.record_id || "");
        if (!ad) return 1;
        if (!bd) return -1;
        return ad.localeCompare(bd) * dir;
      }
      const av = (a[sort] || "").toLowerCase();
      const bv = (b[sort] || "").toLowerCase();
      if (av !== bv) return av.localeCompare(bv) * dir;
      return (a.record_id || "").localeCompare(b.record_id || "");
    });
  }, [allLeads, filters, uniqueFirmsOnly]);

  const selectedLead = useMemo(
    () => allLeads.find((l) => l.record_id === selectedLeadId) || null,
    [allLeads, selectedLeadId]
  );

  const siblingContacts = useMemo(() => {
    if (!selectedLead) return [];
    return allLeads.filter(
      (l) =>
        l.organisation_id === selectedLead.organisation_id &&
        l.record_id !== selectedLead.record_id
    );
  }, [allLeads, selectedLead]);

  useEffect(() => {
    if (!selectedLeadId) {
      setDrawerLogs([]);
      return;
    }
    supabase
      .from("follow_up_logs")
      .select("*")
      .eq("record_id", selectedLeadId)
      .order("id", { ascending: false })
      .then(({ data }) => setDrawerLogs(data || []));
  }, [selectedLeadId]);

  useEffect(() => {
    setPage(1);
  }, [filters, uniqueFirmsOnly, groupByInterest, pageSize]);

  const totalCount = visibleLeads.length;
  const effectivePageSize = pageSize === 0 ? Math.max(totalCount, 1) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalCount / effectivePageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedLeads = useMemo(() => {
    if (pageSize === 0) return visibleLeads;
    const start = (safePage - 1) * effectivePageSize;
    return visibleLeads.slice(start, start + effectivePageSize);
  }, [visibleLeads, safePage, effectivePageSize, pageSize]);

  const groupedSections = useMemo(() => {
    if (!groupByInterest) return [{ label: null, leads: paginatedLeads }];
    const buckets = new Map();
    const orderNames = [...INTEREST_TAGS.map((t) => t.name), "Other"];
    for (const lead of paginatedLeads) {
      const leadTags = getLeadTags(lead);
      const matchedSelected = filters.tags.find((t) => leadTags.includes(t));
      const primaryGroup = matchedSelected || leadTags[0];
      if (!buckets.has(primaryGroup)) buckets.set(primaryGroup, []);
      buckets.get(primaryGroup).push(lead);
    }
    return orderNames
      .filter((name) => buckets.has(name))
      .map((name) => ({ label: name, leads: buckets.get(name) }));
  }, [groupByInterest, paginatedLeads, filters.tags]);

  async function handleSaveLead(recordId, payload) {
    const existing = allLeads.find((l) => l.record_id === recordId);
    if (!existing) return;

    const nowTs = new Date().toISOString();
    const clean = (v) => {
      if (v === null || v === undefined) return null;
      const s = String(v).trim();
      return s === "" ? null : s;
    };

    const newStatus = payload.outreach_status ?? existing.outreach_status;
    let firstContacted = clean(
      "date_first_contacted" in payload ? payload.date_first_contacted : existing.date_first_contacted
    );
    let lastFollowup = clean(
      "last_follow_up_date" in payload ? payload.last_follow_up_date : existing.last_follow_up_date
    );
    const nextFollowup = clean(
      "next_follow_up_date" in payload ? payload.next_follow_up_date : existing.next_follow_up_date
    );
    const owner = clean("marketing_owner" in payload ? payload.marketing_owner : existing.marketing_owner);
    const notes = clean("marketing_notes" in payload ? payload.marketing_notes : existing.marketing_notes);

    const statusChanged = newStatus !== existing.outreach_status;
    if (statusChanged && ACTIVE_OUTREACH_STATUSES.has(newStatus)) {
      if (!firstContacted) firstContacted = today;
      if (!("last_follow_up_date" in payload)) lastFollowup = today;
    }

    const updateObj = {
      outreach_status: newStatus,
      date_first_contacted: firstContacted,
      last_follow_up_date: lastFollowup,
      next_follow_up_date: nextFollowup,
      marketing_owner: owner,
      marketing_notes: notes,
      updated_at: nowTs,
    };

    const { data, error } = await supabase
      .from("leads")
      .update(updateObj)
      .eq("record_id", recordId)
      .select()
      .single();

    if (error) {
      showToast("Failed to save changes");
      return;
    }

    setAllLeads((prev) => prev.map((l) => (l.record_id === recordId ? data : l)));
    showToast(`Saved ${recordId}`);

    if (statusChanged || nextFollowup !== existing.next_follow_up_date) {
      const logEntry = {
        record_id: recordId,
        action_type: statusChanged ? "Status Update" : "Follow-up Updated",
        old_status: existing.outreach_status,
        new_status: newStatus,
        note: statusChanged ? `Status changed to ${newStatus}` : "Follow-up details updated",
        owner,
        next_follow_up_date: nextFollowup,
        created_at: nowTs,
      };
      const { data: logRow } = await supabase
        .from("follow_up_logs")
        .insert(logEntry)
        .select()
        .single();
      if (logRow && selectedLeadId === recordId) {
        setDrawerLogs((prev) => [logRow, ...prev]);
      }
    }
  }

  async function handleAddLog(recordId, { action_type, note, owner, next_follow_up_date }) {
    const existing = allLeads.find((l) => l.record_id === recordId);
    if (!existing) return;

    const nowTs = new Date().toISOString();
    const { data: logRow, error: logErr } = await supabase
      .from("follow_up_logs")
      .insert({
        record_id: recordId,
        action_type,
        old_status: existing.outreach_status,
        new_status: existing.outreach_status,
        note,
        owner: owner || existing.marketing_owner,
        next_follow_up_date: next_follow_up_date ?? existing.next_follow_up_date,
        created_at: nowTs,
      })
      .select()
      .single();

    if (logErr) {
      showToast("Failed to add log");
      return;
    }

    const patchObj = { last_follow_up_date: today, updated_at: nowTs };
    if (next_follow_up_date) patchObj.next_follow_up_date = next_follow_up_date;
    if (owner) patchObj.marketing_owner = owner;

    const { data: updatedLead } = await supabase
      .from("leads")
      .update(patchObj)
      .eq("record_id", recordId)
      .select()
      .single();

    if (updatedLead) {
      setAllLeads((prev) => prev.map((l) => (l.record_id === recordId ? updatedLead : l)));
    }
    if (logRow) setDrawerLogs((prev) => [logRow, ...prev]);
    showToast("Activity logged");
  }

  async function handleLogout() {
    await fetch("/api/logout", { method: "POST" });
    setAuthState("guest");
    setAllLeads([]);
    setExcluded([]);
    setSelectedLeadId(null);
  }

  function toggleSort(col) {
    setFilters((f) => ({
      ...f,
      sort: col,
      order: f.sort === col && f.order === "asc" ? "desc" : "asc",
    }));
  }

  function copyEmail(email, e) {
    e.stopPropagation();
    navigator.clipboard.writeText(email).then(() => showToast(`Copied ${email}`));
  }

  if (authState === "checking" || (authState === "auth" && loading)) {
    return (
      <div className="loading-screen" role="status" aria-live="polite">
        <div className="loading-card">
          <div className="spinner" aria-hidden="true" />
          <div className="loading-title">Investor Leads</div>
          <div className="loading-sub">Loading your leads...</div>
        </div>
      </div>
    );
  }

  if (authState === "guest") {
    return (
      <LoginPage
        onSuccess={() => {
          setAuthState("auth");
          loadData();
        }}
      />
    );
  }

  const statusOptions = ALLOWED_STATUSES.map((s) => ({
    value: s,
    label: shortStatus(s),
  }));

  const activeFilterCount = [
    filters.country,
    filters.category,
    filters.tags.length > 0,
    filters.status,
    filters.verification,
    filters.owner,
    filters.contactTypes.length > 0,
  ].filter(Boolean).length;

  const activeParts = [
    filters.reminder && filters.reminder.replace("_", " "),
    filters.contactTypes.length > 0 &&
      filters.contactTypes
        .map((t) => CONTACT_TYPE_OPTIONS.find((o) => o.value === t)?.label || t)
        .join(", "),
    filters.country,
    filters.tags.length > 0 && filters.tags.join(", "),
    filters.status && shortStatus(filters.status),
    filters.q && `"${filters.q}"`,
  ].filter(Boolean);

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <h1>Investor Leads</h1>
          <span className="subtitle">
            {meta.total} contacts · {meta.organisations} firms · {meta.countries.length} countries
          </span>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setExcludedOpen(true)}
          >
            Excluded ({excluded.length})
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setDownloadOpen(true)}
          >
            <Download size={14} />
            <span>Download</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-logout"
            onClick={handleLogout}
            title="Logout"
            aria-label="Logout"
          >
            <LogOut size={14} />
            <span className="logout-text">Logout</span>
          </button>
        </div>
      </header>

      <main className="container">
        {/* Mobile Tiny Leads Tag (replaces full-width All Leads card on mobile) */}
        <div className="mobile-leads-tag-row">
          <button
            type="button"
            className={`mobile-leads-tag${!filters.reminder && filters.contactTypes.length === 0 ? " active" : ""}`}
            onClick={() => setFilters((f) => ({ ...f, reminder: "", contactTypes: [] }))}
          >
            Leads - {meta.total}
          </button>
        </div>

        {/* KPI Summary Cards */}
        <section className="kpi-grid">
          <button
            type="button"
            className={`kpi-card${!filters.reminder && filters.contactTypes.length === 0 ? " active" : ""}`}
            onClick={() => setFilters((f) => ({ ...f, reminder: "", contactTypes: [] }))}
          >
            <span className="kpi-label">All Leads</span>
            <span className="kpi-value">{meta.total}</span>
            <span className="kpi-sub">{meta.organisations} firms</span>
          </button>
          <button
            type="button"
            className={`kpi-card kpi-danger${meta.overdue > 0 ? " has-items" : ""}${
              filters.reminder === "overdue" ? " active" : ""
            }`}
            onClick={() => setFilters((f) => ({ ...f, reminder: "overdue", contactTypes: [] }))}
          >
            <span className="kpi-label">Overdue</span>
            <span className="kpi-value">{meta.overdue}</span>
            <span className="kpi-sub">Needs action</span>
          </button>
          <button
            type="button"
            className={`kpi-card kpi-warning${meta.dueToday > 0 ? " has-items" : ""}${
              filters.reminder === "due_today" ? " active" : ""
            }`}
            onClick={() => setFilters((f) => ({ ...f, reminder: "due_today", contactTypes: [] }))}
          >
            <span className="kpi-label">Due Today</span>
            <span className="kpi-value">{meta.dueToday}</span>
            <span className="kpi-sub">{today}</span>
          </button>
          <button
            type="button"
            className={`kpi-card kpi-info${filters.reminder === "upcoming" ? " active" : ""}`}
            onClick={() => setFilters((f) => ({ ...f, reminder: "upcoming", contactTypes: [] }))}
          >
            <span className="kpi-label">Upcoming</span>
            <span className="kpi-value">{meta.upcoming}</span>
            <span className="kpi-sub">Scheduled</span>
          </button>
          <button
            type="button"
            className={`kpi-card kpi-success${
              filters.contactTypes.length === 1 && filters.contactTypes[0] === "email" ? " active" : ""
            }`}
            onClick={() => setFilters((f) => ({ ...f, reminder: "", contactTypes: ["email"] }))}
          >
            <span className="kpi-label">Has Email</span>
            <span className="kpi-value">{meta.contactReady}</span>
            <span className="kpi-sub">Ready to email</span>
          </button>
        </section>

        {/* Status Pills */}
        <section className="status-bar">
          <button
            type="button"
            className={`status-pill${filters.status === "" ? " active" : ""}`}
            onClick={() => setFilters((f) => ({ ...f, status: "" }))}
          >
            All <span className="pill-count">{meta.total}</span>
          </button>
          {ALLOWED_STATUSES.map((st) => {
            const cnt = meta.byStatus[st] || 0;
            if (
              cnt === 0 &&
              !["Ready for Outreach", "Contacted", "Replied", "Meeting Scheduled", "Interested", "Not Interested"].includes(st)
            ) {
              return null;
            }
            return (
              <button
                key={st}
                type="button"
                className={`status-pill${filters.status === st ? " active" : ""}`}
                onClick={() => setFilters((f) => ({ ...f, status: st }))}
              >
                {shortStatus(st)} <span className="pill-count">{cnt}</span>
              </button>
            );
          })}
        </section>

        {/* Search & Filters */}
        <section className="filters-panel">
          <div className="filters-top-row">
            <div className="search-box">
              <Search size={15} className="search-icon" aria-hidden="true" />
              <input
                type="search"
                placeholder="Search firm, person, email, city, sector..."
                value={filters.q}
                onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary mobile-only"
              onClick={() => setMobileFiltersOpen((o) => !o)}
            >
              <SlidersHorizontal size={14} />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="filter-count-badge">{activeFilterCount}</span>
              )}
            </button>
          </div>

          <div className={`filters-row${mobileFiltersOpen ? " open" : ""}`}>
            <SearchableSelect
              value={filters.country}
              onChange={(v) => setFilters((f) => ({ ...f, country: v }))}
              options={[
                { value: "", label: "All Countries" },
                ...meta.countries.map((c) => ({ value: c.country, label: `${c.country} (${c.count})` })),
              ]}
              placeholder="Country"
              ariaLabel="Country"
            />
            <SearchableSelect
              value={filters.category}
              onChange={(v) => setFilters((f) => ({ ...f, category: v }))}
              options={[{ value: "", label: "All Categories" }, ...meta.categories]}
              placeholder="Category"
              ariaLabel="Category"
            />
            <MultiCheckboxSelect
              searchable
              selected={filters.tags}
              onChange={(v) => setFilters((f) => ({ ...f, tags: v }))}
              options={INTEREST_TAGS.map((t) => ({
                value: t.name,
                label: `${t.name} (${meta.tagCounts[t.name] || 0})`,
              }))}
              placeholder="All Interests"
              ariaLabel="Area of Interest"
            />
            <SearchableSelect
              value={filters.status}
              onChange={(v) => setFilters((f) => ({ ...f, status: v }))}
              options={[{ value: "", label: "All Statuses" }, ...statusOptions]}
              placeholder="Status"
              ariaLabel="Status"
            />
            <SearchableSelect
              value={filters.verification}
              onChange={(v) => setFilters((f) => ({ ...f, verification: v }))}
              options={[{ value: "", label: "All Verification" }, ...meta.verifications]}
              placeholder="Verification"
              ariaLabel="Verification"
            />
            <SearchableSelect
              value={filters.owner}
              onChange={(v) => setFilters((f) => ({ ...f, owner: v }))}
              options={[{ value: "", label: "All Admins" }, ...meta.owners]}
              placeholder="Admin"
              ariaLabel="Admin"
            />
            <MultiCheckboxSelect
              selected={filters.contactTypes}
              onChange={(v) => setFilters((f) => ({ ...f, contactTypes: v }))}
              options={CONTACT_TYPE_OPTIONS}
              placeholder="Contact"
              ariaLabel="Contact Type"
            />
            <label className="checkbox-pill">
              <input
                type="checkbox"
                checked={uniqueFirmsOnly}
                onChange={(e) => setUniqueFirmsOnly(e.target.checked)}
              />
              <span>One per Firm</span>
            </label>
            <label className="checkbox-pill">
              <input
                type="checkbox"
                checked={groupByInterest}
                onChange={(e) => setGroupByInterest(e.target.checked)}
              />
              <span>Group by Interest</span>
            </label>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setGroupByInterest(false);
                setFilters((f) => ({
                  ...f,
                  q: "",
                  country: "",
                  category: "",
                  tags: [],
                  status: "",
                  verification: "",
                  owner: "",
                  contactTypes: [],
                  reminder: "",
                }));
              }}
            >
              Reset
            </button>
          </div>

          <div className="results-meta">
            <span>
              {visibleLeads.length} {uniqueFirmsOnly ? `firm${visibleLeads.length === 1 ? "" : "s"}` : `lead${visibleLeads.length === 1 ? "" : "s"}`}
            </span>
            <span className="filter-summary">{activeParts.join(" · ")}</span>
          </div>
        </section>

        {/* Desktop Table & Mobile Cards */}
        <section className="table-card">
          <div className="table-wrap desktop-only-table">
            <table>
              <thead>
                <tr>
                  <th className="sortable" onClick={() => toggleSort("company_name")}>Firm</th>
                  <th className="sortable" onClick={() => toggleSort("country")}>Country</th>
                  <th>Contact</th>
                  <th className="sortable" onClick={() => toggleSort("outreach_status")}>Status</th>
                  <th className="sortable" onClick={() => toggleSort("next_follow_up_date")}>Follow-up</th>
                  <th>Admin &amp; Notes</th>
                </tr>
              </thead>
              <tbody>
                {visibleLeads.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty-state">No matching leads.</td>
                  </tr>
                ) : (
                  groupedSections.map((sec) => (
                    <Fragment key={`grp-${sec.label || "all"}`}>
                      {sec.label && (
                        <tr className="group-header-row">
                          <td colSpan={6}>
                            {sec.label} ({sec.leads.length})
                          </td>
                        </tr>
                      )}
                      {sec.leads.map((lead) => {
                        const emailOk = hasPublicEmail(lead.official_email);
                        const contactUrl =
                          lead.contact_page_url || (isUrl(lead.email_source_url) ? lead.email_source_url : "");
                        const leadTags = getLeadTags(lead);
                        return (
                          <tr key={lead.record_id} onClick={() => setSelectedLeadId(lead.record_id)}>
                            <td>
                              <div className="cell-title">{lead.company_name}</div>
                              <div className="cell-sub">
                                {lead.primary_category || ""} · {lead.record_id}
                              </div>
                              <div className="lead-tags">
                                {leadTags.slice(0, 3).map((tag) => (
                                  <span
                                    key={tag}
                                    className={`tag-chip${PRIORITY_TAGS.has(tag) ? " priority" : ""}`}
                                  >
                                    {tag}
                                  </span>
                                ))}
                                {leadTags.length > 3 && (
                                  <span className="tag-chip">+{leadTags.length - 3}</span>
                                )}
                              </div>
                            </td>
                            <td>
                              <div>{lead.country || ""}</div>
                              <div className="cell-sub">{lead.city || ""}</div>
                            </td>
                            <td>
                              <div className="cell-title">
                                {lead.contact_person_name || <span className="muted-dash">Organisation contact</span>}
                                {uniqueFirmsOnly && (firmContactCounts[lead.organisation_id || lead.record_id] || 1) > 1 && (
                                  <span className="badge badge-outline" style={{ marginLeft: 6 }}>
                                    +{firmContactCounts[lead.organisation_id || lead.record_id] - 1} more
                                  </span>
                                )}
                              </div>
                              <div className="cell-sub">{lead.designation || ""}</div>
                              {emailOk ? (
                                <div className="email-row">
                                  <span className="email-text">{lead.official_email}</span>
                                  <button
                                    type="button"
                                    className="copy-btn"
                                    onClick={(e) => copyEmail(lead.official_email, e)}
                                    title="Copy email"
                                  >
                                    <Copy size={11} />
                                    <span>Copy</span>
                                  </button>
                                </div>
                              ) : contactUrl ? (
                                <div className="email-row" onClick={(e) => e.stopPropagation()}>
                                  <a
                                    className="tap-link"
                                    href={contactUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    <span>Contact Page</span>
                                    <ExternalLink size={12} />
                                  </a>
                                </div>
                              ) : isUrl(lead.official_website) ? (
                                <div className="email-row" onClick={(e) => e.stopPropagation()}>
                                  <a
                                    className="tap-link"
                                    href={lead.official_website}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    <span>Website</span>
                                    <ExternalLink size={12} />
                                  </a>
                                </div>
                              ) : (
                                <div className="cell-sub">{lead.email_type || "No public email"}</div>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <SearchableSelect
                                inline
                                value={lead.outreach_status || "Ready for Outreach"}
                                onChange={(val) => handleSaveLead(lead.record_id, { outreach_status: val })}
                                options={statusOptions}
                                placeholder="Status"
                              />
                            </td>
                            <td>
                              <FollowupBadge lead={lead} today={today} />
                              {lead.last_follow_up_date && (
                                <div className="cell-sub">Last: {lead.last_follow_up_date}</div>
                              )}
                            </td>
                            <td>
                              <div>
                                {lead.marketing_owner || <span className="muted-dash">Unassigned</span>}
                              </div>
                              <div className="notes-preview" title={lead.marketing_notes || ""}>
                                {lead.marketing_notes || ""}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mobile-cards">
            {visibleLeads.length === 0 ? (
              <div className="empty-state">No matching leads.</div>
            ) : (
              groupedSections.map((sec) => (
                <div key={`mgrp-${sec.label || "all"}`}>
                  {sec.label && (
                    <div className="group-header-card">
                      {sec.label} ({sec.leads.length})
                    </div>
                  )}
                  {sec.leads.map((lead) => {
                    const emailOk = hasPublicEmail(lead.official_email);
                    const contactUrl =
                      lead.contact_page_url || (isUrl(lead.email_source_url) ? lead.email_source_url : "");
                    const hasPhone =
                      lead.public_phone &&
                      !["not publicly available", "none", "n/a"].includes(lead.public_phone.trim().toLowerCase());
                    const loc = [lead.city, lead.country].filter(Boolean).join(", ");
                    const leadTags = getLeadTags(lead);
                    return (
                      <article
                        key={lead.record_id}
                        className="lead-card"
                        onClick={() => setSelectedLeadId(lead.record_id)}
                      >
                        <div className="lead-card-top">
                          <div>
                            <div className="cell-title">{lead.company_name}</div>
                            <div className="lead-card-meta">
                              {lead.primary_category || ""} · {loc}
                            </div>
                          </div>
                          <ChevronRight size={18} className="lead-card-chevron" aria-hidden="true" />
                        </div>
                        <div className="lead-tags">
                          {leadTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className={`tag-chip${PRIORITY_TAGS.has(tag) ? " priority" : ""}`}
                            >
                              {tag}
                            </span>
                          ))}
                          {leadTags.length > 3 && (
                            <span className="tag-chip">+{leadTags.length - 3}</span>
                          )}
                        </div>
                        <div className="lead-card-contact">
                          <strong>{lead.contact_person_name || "Organisation contact"}</strong>
                          {lead.designation && <span className="cell-sub"> · {lead.designation}</span>}
                          {uniqueFirmsOnly && (firmContactCounts[lead.organisation_id || lead.record_id] || 1) > 1 && (
                            <span className="badge badge-outline" style={{ marginLeft: 6 }}>
                              +{firmContactCounts[lead.organisation_id || lead.record_id] - 1} more
                            </span>
                          )}
                        </div>
                        <div className="lead-card-links" onClick={(e) => e.stopPropagation()}>
                          {emailOk ? (
                            <>
                              <a className="tap-link" href={`mailto:${lead.official_email}`}>
                                {lead.official_email}
                              </a>
                              <button
                                type="button"
                                className="copy-btn"
                                onClick={(e) => copyEmail(lead.official_email, e)}
                              >
                                <Copy size={11} />
                                <span>Copy</span>
                              </button>
                            </>
                          ) : contactUrl ? (
                            <a
                              className="tap-link"
                              href={contactUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <span>Contact Page</span>
                              <ExternalLink size={12} />
                            </a>
                          ) : isUrl(lead.official_website) ? (
                            <a
                              className="tap-link"
                              href={lead.official_website}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <span>Website</span>
                              <ExternalLink size={12} />
                            </a>
                          ) : (
                            <span className="cell-sub">{lead.email_type || "No public email"}</span>
                          )}
                          {hasPhone && (
                            <a className="tap-link" href={`tel:${lead.public_phone}`}>
                              <Phone size={12} />
                              <span>Call</span>
                            </a>
                          )}
                        </div>
                        <div className="lead-card-actions">
                          <div onClick={(e) => e.stopPropagation()}>
                            <SearchableSelect
                              inline
                              value={lead.outreach_status || "Ready for Outreach"}
                              onChange={(val) => handleSaveLead(lead.record_id, { outreach_status: val })}
                              options={statusOptions}
                              placeholder="Status"
                            />
                          </div>
                          {lead.next_follow_up_date && (
                            <div>
                              <FollowupBadge lead={lead} today={today} />
                            </div>
                          )}
                        </div>
                        {(lead.marketing_owner || lead.marketing_notes) && (
                          <div className="lead-card-meta">
                            {lead.marketing_owner ? `Admin: ${lead.marketing_owner}` : ""}
                            {lead.marketing_owner && lead.marketing_notes ? " · " : ""}
                            {lead.marketing_notes || ""}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Pagination Bar */}
        {totalCount > 0 && (
          <nav className="pagination-bar" aria-label="Pagination">
            <div className="pagination-info">
              Showing {pageSize === 0 ? 1 : (safePage - 1) * effectivePageSize + 1}–
              {pageSize === 0 ? totalCount : Math.min(safePage * effectivePageSize, totalCount)} of{" "}
              {totalCount}
            </div>

            <div className="pagination-controls">
              <button
                type="button"
                className="btn btn-xs btn-secondary"
                disabled={safePage <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Prev
              </button>

              {(() => {
                const pages = [];
                for (let i = 1; i <= totalPages; i++) {
                  if (i === 1 || i === totalPages || Math.abs(i - safePage) <= 1) {
                    pages.push(i);
                  } else if (pages[pages.length - 1] !== "...") {
                    pages.push("...");
                  }
                }
                return pages.map((p, idx) =>
                  p === "..." ? (
                    <span key={`dots-${idx}`} className="pagination-dots">
                      …
                    </span>
                  ) : (
                    <button
                      key={p}
                      type="button"
                      className={`btn btn-xs ${p === safePage ? "btn-primary" : "btn-secondary"}`}
                      onClick={() => {
                        setPage(p);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      {p}
                    </button>
                  )
                );
              })()}

              <button
                type="button"
                className="btn btn-xs btn-secondary"
                disabled={safePage >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Next
              </button>
            </div>

            <div className="pagination-size">
              <SearchableSelect
                inline
                value={String(pageSize)}
                onChange={(val) => setPageSize(Number(val))}
                options={[
                  { value: "15", label: "15 / page" },
                  { value: "25", label: "25 / page" },
                  { value: "50", label: "50 / page" },
                  { value: "100", label: "100 / page" },
                  { value: "0", label: "Show All" },
                ]}
                placeholder="25 / page"
                ariaLabel="Rows per page"
              />
            </div>
          </nav>
        )}
      </main>

      <LeadDrawer
        lead={selectedLead}
        logs={drawerLogs}
        siblings={siblingContacts}
        owners={meta.owners}
        onClose={() => setSelectedLeadId(null)}
        onSelectLead={(id) => setSelectedLeadId(id)}
        onSaveLead={handleSaveLead}
        onAddLog={handleAddLog}
      />

      <DownloadModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        allLeads={allLeads}
        currentFilters={filters}
        countries={meta.countries}
        categories={meta.categories}
        verifications={meta.verifications}
        filterFn={filterLeads}
      />

      <ExcludedModal
        open={excludedOpen}
        onClose={() => setExcludedOpen(false)}
        excluded={excluded}
        countries={meta.countries}
      />

      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
