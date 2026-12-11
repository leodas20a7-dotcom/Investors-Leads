import { useEffect, useMemo, useState } from "react";
import SearchableSelect from "./SearchableSelect";
import MultiCheckboxSelect from "./MultiCheckboxSelect";
import { ALLOWED_STATUSES, INTEREST_TAGS, shortStatus } from "../lib/constants";
import { exportToCsv, exportToExcel, exportToPdf } from "../lib/export";

const CONTACT_TYPE_OPTIONS = [
  { value: "email", label: "Email" },
  { value: "no_email", label: "No Email" },
  { value: "contact_us", label: "Contact Us" },
  { value: "website", label: "Only Website" },
];

export default function DownloadModal({
  open,
  onClose,
  allLeads,
  currentFilters,
  countries,
  categories,
  verifications,
  filterFn,
}) {
  const [scope, setScope] = useState("all");
  const [dlFilters, setDlFilters] = useState({
    country: "",
    category: "",
    tags: [],
    status: "",
    verification: "",
    reminder: "",
    q: "",
    contactTypes: [],
  });

  useEffect(() => {
    if (!open) return;
    const hasActive = Boolean(
      currentFilters.q ||
        currentFilters.country ||
        currentFilters.category ||
        currentFilters.tags?.length ||
        currentFilters.status ||
        currentFilters.verification ||
        currentFilters.reminder ||
        currentFilters.contactTypes?.length
    );
    if (hasActive) {
      setDlFilters({
        country: currentFilters.country || "",
        category: currentFilters.category || "",
        tags: currentFilters.tags || [],
        status: currentFilters.status || "",
        verification: currentFilters.verification || "",
        reminder: currentFilters.reminder || "",
        q: currentFilters.q || "",
        contactTypes: currentFilters.contactTypes || [],
      });
      setScope("filtered");
    } else {
      setScope("all");
    }
  }, [open, currentFilters]);

  const exportRows = useMemo(() => {
    if (scope === "all") return allLeads;
    return filterFn(allLeads, dlFilters);
  }, [scope, allLeads, dlFilters, filterFn]);

  if (!open) return null;

  const scopeLabel =
    scope === "all"
      ? "Entire Database (All Leads)"
      : [
          dlFilters.country && `country: ${dlFilters.country}`,
          dlFilters.category && `category: ${dlFilters.category}`,
          dlFilters.tags?.length && `interest: ${dlFilters.tags.join(", ")}`,
          dlFilters.status && `status: ${shortStatus(dlFilters.status)}`,
          dlFilters.verification && `verified: ${dlFilters.verification}`,
          dlFilters.reminder && `reminder: ${dlFilters.reminder}`,
          dlFilters.contactTypes?.length && `contact: ${dlFilters.contactTypes.join(", ")}`,
          dlFilters.q && `q: ${dlFilters.q}`,
        ]
          .filter(Boolean)
          .join(" | ") || "Filtered";

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal modal-sm" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h2>Download Leads</h2>
            <p className="subtitle">Export the entire database or choose filters below.</p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            &times;
          </button>
        </div>

        <div className="download-body">
          <div className="scope-tabs">
            <button
              type="button"
              className={`scope-tab${scope === "all" ? " active" : ""}`}
              onClick={() => setScope("all")}
            >
              Entire Database
            </button>
            <button
              type="button"
              className={`scope-tab${scope === "filtered" ? " active" : ""}`}
              onClick={() => setScope("filtered")}
            >
              Filtered
            </button>
          </div>

          {scope === "filtered" && (
            <div className="download-filters">
              <div className="download-filters-head">
                <span>Filter Options</span>
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  onClick={() =>
                    setDlFilters({
                      country: currentFilters.country || "",
                      category: currentFilters.category || "",
                      tags: currentFilters.tags || [],
                      status: currentFilters.status || "",
                      verification: currentFilters.verification || "",
                      reminder: currentFilters.reminder || "",
                      q: currentFilters.q || "",
                      contactTypes: currentFilters.contactTypes || [],
                    })
                  }
                >
                  Use Current View
                </button>
              </div>
              <div className="form-grid">
                <div className="form-group">
                  <label>Country</label>
                  <SearchableSelect
                    value={dlFilters.country}
                    onChange={(v) => setDlFilters((f) => ({ ...f, country: v }))}
                    options={[{ value: "", label: "All Countries" }, ...countries.map((c) => ({ value: c.country, label: `${c.country} (${c.count})` }))]}
                    placeholder="All Countries"
                  />
                </div>
                <div className="form-group">
                  <label>Category</label>
                  <SearchableSelect
                    value={dlFilters.category}
                    onChange={(v) => setDlFilters((f) => ({ ...f, category: v }))}
                    options={[{ value: "", label: "All Categories" }, ...categories.map((c) => ({ value: c, label: c }))]}
                    placeholder="All Categories"
                  />
                </div>
                <div className="form-group">
                  <label>Area of Interest</label>
                  <MultiCheckboxSelect
                    searchable
                    selected={dlFilters.tags}
                    onChange={(v) => setDlFilters((f) => ({ ...f, tags: v }))}
                    options={INTEREST_TAGS.map((t) => ({ value: t.name, label: t.name }))}
                    placeholder="All Areas"
                    ariaLabel="Area of Interest"
                  />
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <SearchableSelect
                    value={dlFilters.status}
                    onChange={(v) => setDlFilters((f) => ({ ...f, status: v }))}
                    options={[{ value: "", label: "All Statuses" }, ...ALLOWED_STATUSES.map((s) => ({ value: s, label: shortStatus(s) }))]}
                    placeholder="All Statuses"
                  />
                </div>
                <div className="form-group">
                  <label>Verified</label>
                  <SearchableSelect
                    value={dlFilters.verification}
                    onChange={(v) => setDlFilters((f) => ({ ...f, verification: v }))}
                    options={[{ value: "", label: "All" }, ...verifications.map((v) => ({ value: v, label: v }))]}
                    placeholder="All"
                  />
                </div>
                <div className="form-group">
                  <label>Reminder</label>
                  <SearchableSelect
                    value={dlFilters.reminder}
                    onChange={(v) => setDlFilters((f) => ({ ...f, reminder: v }))}
                    options={[
                      { value: "", label: "Any" },
                      { value: "overdue", label: "Overdue" },
                      { value: "due_today", label: "Due Today" },
                      { value: "upcoming", label: "Upcoming" },
                    ]}
                    placeholder="Any"
                  />
                </div>
                <div className="form-group">
                  <label>Contact</label>
                  <MultiCheckboxSelect
                    selected={dlFilters.contactTypes}
                    onChange={(v) => setDlFilters((f) => ({ ...f, contactTypes: v }))}
                    options={CONTACT_TYPE_OPTIONS}
                    placeholder="All Contacts"
                    ariaLabel="Contact Type"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="dlSearchInput">Keyword</label>
                  <input
                    id="dlSearchInput"
                    type="search"
                    placeholder="Firm, contact, city..."
                    value={dlFilters.q}
                    onChange={(e) => setDlFilters((f) => ({ ...f, q: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="download-preview">
            Ready: {exportRows.length} lead{exportRows.length === 1 ? "" : "s"} ({scope === "all" ? "Entire Database" : "Filtered"})
          </div>

          <div className="download-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => exportToExcel(exportRows)}
            >
              Download Excel (.xlsx)
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => exportToPdf(exportRows, scopeLabel)}
            >
              Download PDF (.pdf)
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => exportToCsv(exportRows)}
            >
              CSV
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
