import { useEffect, useState } from "react";
import {
  ChevronLeft,
  Clock,
  ExternalLink,
  Globe,
  Info,
  Linkedin,
  Mail,
  Phone,
} from "lucide-react";
import SearchableSelect from "./SearchableSelect";
import {
  ALLOWED_STATUSES,
  PRIORITY_TAGS,
  getLeadTags,
  hasPublicEmail,
  isUrl,
  shortStatus,
} from "../lib/constants";

function isMeaningful(val) {
  if (!val) return false;
  const low = String(val).trim().toLowerCase();
  return !["", "not publicly available", "not checked", "none", "n/a", "-"].includes(low);
}

function getInitials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function DetailPairs({ pairs }) {
  const visible = pairs.filter(([, value]) => isMeaningful(value));
  if (visible.length === 0) {
    return <div className="cell-sub">No additional details recorded yet.</div>;
  }
  return (
    <div className="detail-grid">
      {visible.map(([label, value]) => (
        <div key={label} style={{ display: "contents" }}>
          <div className="detail-label">{label}</div>
          <div className="detail-value">
            {isUrl(value) ? (
              <a href={value} target="_blank" rel="noopener noreferrer">
                {value}
              </a>
            ) : (
              value
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function LeadDrawer({
  lead,
  logs,
  siblings,
  owners,
  onClose,
  onSelectLead,
  onSaveLead,
  onAddLog,
}) {
  const [mobileTab, setMobileTab] = useState("contact");
  const [showFollowup, setShowFollowup] = useState(false);
  const [showRouteTip, setShowRouteTip] = useState(false);
  const [status, setStatus] = useState("Ready for Outreach");
  const [owner, setOwner] = useState("");
  const [firstContacted, setFirstContacted] = useState("");
  const [lastFollowup, setLastFollowup] = useState("");
  const [nextFollowup, setNextFollowup] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const [logAction, setLogAction] = useState("Email Sent");
  const [logNote, setLogNote] = useState("");
  const [logging, setLogging] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setMobileTab("contact");
    setShowFollowup(false);
    setShowRouteTip(false);
    setStatus(lead.outreach_status || "Ready for Outreach");
    setOwner(lead.marketing_owner || "");
    setFirstContacted(lead.date_first_contacted || "");
    setLastFollowup(lead.last_follow_up_date || "");
    setNextFollowup(lead.next_follow_up_date || "");
    setNotes(lead.marketing_notes || "");
    setLogNote("");
  }, [lead]);

  if (!lead) return null;

  const statusOptions = ALLOWED_STATUSES.map((s) => ({
    value: s,
    label: shortStatus(s),
  }));

  const logOptions = [
    { value: "Email Sent", label: "Email" },
    { value: "LinkedIn Message", label: "LinkedIn" },
    { value: "Call / Meeting", label: "Call / Meeting" },
    { value: "Follow-up Note", label: "Note" },
  ];

  function addDays(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setNextFollowup(d.toISOString().slice(0, 10));
  }

  async function handleSave() {
    setSaving(true);
    try {
      await onSaveLead(lead.record_id, {
        outreach_status: status,
        marketing_owner: owner,
        date_first_contacted: firstContacted,
        last_follow_up_date: lastFollowup,
        next_follow_up_date: nextFollowup,
        marketing_notes: notes,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddLog() {
    if (!logNote.trim()) return;
    setLogging(true);
    try {
      await onAddLog(lead.record_id, {
        action_type: logAction,
        note: logNote.trim(),
        owner: owner.trim() || null,
        next_follow_up_date: nextFollowup || null,
      });
      setLogNote("");
    } finally {
      setLogging(false);
    }
  }

  const verClass =
    lead.verification_status === "Verified"
      ? "badge-success"
      : lead.verification_status === "Partially Verified"
      ? "badge-warning"
      : "badge-neutral";

  const emailOk = hasPublicEmail(lead.official_email);
  const phoneOk = isMeaningful(lead.public_phone);
  const contactPageUrl =
    (lead.contact_page_url || "").startsWith("http")
      ? lead.contact_page_url
      : isUrl(lead.email_source_url)
      ? lead.email_source_url
      : "";
  const websiteOk = isUrl(lead.official_website);
  const contactLinkedinOk = isUrl(lead.contact_linkedin_url);
  const companyLinkedinOk = isUrl(lead.company_linkedin_url);

  const ticket = [lead.currency, lead.typical_ticket_size]
    .filter((v) => isMeaningful(v))
    .join(" ");
  const range =
    isMeaningful(lead.min_investment_amount) || isMeaningful(lead.max_investment_amount)
      ? `${lead.min_investment_amount || "?"} – ${lead.max_investment_amount || "?"}`
      : "";

  const heroTitle = lead.contact_person_name || lead.company_name;
  const heroSubtitle = lead.contact_person_name
    ? [lead.designation, lead.company_name].filter(Boolean).join(" · ")
    : [lead.primary_category, lead.secondary_category].filter(Boolean).join(" · ");

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" data-mobile-tab={mobileTab}>
        {/* Top Bar */}
        <div className="drawer-nav">
          <button
            type="button"
            className="drawer-back-btn"
            onClick={onClose}
            aria-label="Back"
          >
            <ChevronLeft size={20} />
          </button>
          <span className="drawer-nav-title" title={lead.company_name || ""}>
            {lead.company_name || "CONTACT"}
          </span>
          <div className="drawer-nav-right">
            {lead.suggested_route && (
              <div className="info-tip-wrap">
                <button
                  type="button"
                  className={`info-icon-btn${showRouteTip ? " active" : ""}`}
                  aria-label="How to reach them"
                  onClick={() => setShowRouteTip((prev) => !prev)}
                >
                  <Info size={15} />
                </button>
                {showRouteTip && (
                  <div className="info-tooltip" role="tooltip">
                    <div className="info-tooltip-title">How to Reach Them</div>
                    <div>{lead.suggested_route}</div>
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              className={`btn btn-xs ${showFollowup ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setShowFollowup((prev) => !prev)}
            >
              {showFollowup ? "Hide Follow-up" : "Follow-up"}
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {/* Centered Contact / Firm Hero */}
          <section className="drawer-hero">
            <div className="drawer-avatar" aria-hidden="true">
              {getInitials(heroTitle)}
            </div>
            <h2 className="drawer-hero-name">{heroTitle}</h2>
            {heroSubtitle && <p className="drawer-hero-sub">{heroSubtitle}</p>}
            <div className="drawer-hero-pills">
              <span className="badge badge-neutral">{lead.record_id}</span>
              <span className={`badge ${verClass}`}>
                {lead.verification_status || "Unknown"}
              </span>
              {(lead.city || lead.country) && (
                <span className="badge badge-outline">
                  {[lead.city, lead.country].filter(Boolean).join(", ")}
                </span>
              )}
            </div>

            {/* Circular Quick Actions */}
            <div className="quick-actions-row">
              {phoneOk ? (
                <a className="quick-action-item" href={`tel:${lead.public_phone}`}>
                  <span className="quick-action-circle"><Phone size={17} /></span>
                  <span className="quick-action-label">Call</span>
                </a>
              ) : (
                <span className="quick-action-item disabled">
                  <span className="quick-action-circle"><Phone size={17} /></span>
                  <span className="quick-action-label">Call</span>
                </span>
              )}

              {emailOk ? (
                <a className="quick-action-item" href={`mailto:${lead.official_email}`}>
                  <span className="quick-action-circle"><Mail size={17} /></span>
                  <span className="quick-action-label">Email</span>
                </a>
              ) : (
                <span className="quick-action-item disabled">
                  <span className="quick-action-circle"><Mail size={17} /></span>
                  <span className="quick-action-label">Email</span>
                </span>
              )}

              {contactPageUrl ? (
                <a
                  className="quick-action-item"
                  href={contactPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="quick-action-circle"><ExternalLink size={17} /></span>
                  <span className="quick-action-label">Contact</span>
                </a>
              ) : (
                <span className="quick-action-item disabled">
                  <span className="quick-action-circle"><ExternalLink size={17} /></span>
                  <span className="quick-action-label">Contact</span>
                </span>
              )}

              {websiteOk ? (
                <a
                  className="quick-action-item"
                  href={lead.official_website}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="quick-action-circle"><Globe size={17} /></span>
                  <span className="quick-action-label">Website</span>
                </a>
              ) : (
                <span className="quick-action-item disabled">
                  <span className="quick-action-circle"><Globe size={17} /></span>
                  <span className="quick-action-label">Website</span>
                </span>
              )}

              <button
                type="button"
                className={`quick-action-item${showFollowup ? " active" : ""}`}
                onClick={() => setShowFollowup((prev) => !prev)}
              >
                <span className="quick-action-circle"><Clock size={17} /></span>
                <span className="quick-action-label">Remind</span>
              </button>
            </div>
          </section>

          {/* Mobile 2-Tab Switcher */}
          <div className="mobile-drawer-tabs" role="tablist">
            <button
              type="button"
              className={`drawer-tab${mobileTab === "contact" ? " active" : ""}`}
              onClick={() => setMobileTab("contact")}
            >
              Contact Info
            </button>
            <button
              type="button"
              className={`drawer-tab${mobileTab === "profile" ? " active" : ""}`}
              onClick={() => setMobileTab("profile")}
            >
              Firm Profile
            </button>
          </div>

          {showFollowup && (
            <>
              {/* Follow-Up Editor */}
              <section className="drawer-section highlight-section">
                <h3>Follow-Up</h3>
                <div className="form-grid">
                  <div className="form-group">
                    <label>Status</label>
                    <SearchableSelect
                      value={status}
                      onChange={setStatus}
                      options={statusOptions}
                      placeholder="Status"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="editOwnerInput">Admin</label>
                    <input
                      id="editOwnerInput"
                      type="text"
                      list="ownersDatalist"
                      placeholder="Assign to..."
                      value={owner}
                      onChange={(e) => setOwner(e.target.value)}
                    />
                    <datalist id="ownersDatalist">
                      {owners.map((o) => (
                        <option key={o} value={o} />
                      ))}
                    </datalist>
                  </div>
                  <div className="form-group">
                    <label htmlFor="editFirstDate">First Contacted</label>
                    <input
                      id="editFirstDate"
                      type="date"
                      value={firstContacted}
                      onChange={(e) => setFirstContacted(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="editLastDate">Last Follow-up</label>
                    <input
                      id="editLastDate"
                      type="date"
                      value={lastFollowup}
                      onChange={(e) => setLastFollowup(e.target.value)}
                    />
                  </div>
                  <div className="form-group full-width">
                    <label htmlFor="editNextDate">Next Reminder</label>
                    <div className="date-quick-row">
                      <input
                        id="editNextDate"
                        type="date"
                        value={nextFollowup}
                        onChange={(e) => setNextFollowup(e.target.value)}
                      />
                      <button type="button" className="btn btn-xs btn-secondary" onClick={() => addDays(3)}>+3d</button>
                      <button type="button" className="btn btn-xs btn-secondary" onClick={() => addDays(7)}>+7d</button>
                      <button type="button" className="btn btn-xs btn-secondary" onClick={() => addDays(14)}>+14d</button>
                      <button type="button" className="btn btn-xs btn-ghost" onClick={() => setNextFollowup("")}>Clear</button>
                    </div>
                  </div>
                  <div className="form-group full-width">
                    <label htmlFor="editNotesArea">Notes</label>
                    <textarea
                      id="editNotesArea"
                      rows={3}
                      placeholder="Add notes, intro path, or feedback..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>
                </div>
                <div className="drawer-actions">
                  <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
                    {saving ? "Saving..." : "Save"}
                  </button>
                </div>
              </section>

              {/* Quick Log */}
              <section className="drawer-section">
                <h3>Quick Log</h3>
                <div className="log-form">
                  <SearchableSelect
                    value={logAction}
                    onChange={setLogAction}
                    options={logOptions}
                    placeholder="Type"
                  />
                  <input
                    type="text"
                    placeholder="What happened?"
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                  />
                  <button type="button" className="btn btn-secondary" onClick={handleAddLog} disabled={logging}>
                    Add
                  </button>
                </div>
              </section>
            </>
          )}

          {/* Social & Links */}
          <section className="drawer-section" data-tab-panel="contact">
            <h3>Social &amp; Links</h3>
            <div className="social-pills-row">
              {contactLinkedinOk && (
                <a className="social-pill" href={lead.contact_linkedin_url} target="_blank" rel="noopener noreferrer">
                  <Linkedin size={13} />
                  <span>Contact LinkedIn</span>
                </a>
              )}
              {companyLinkedinOk && (
                <a className="social-pill" href={lead.company_linkedin_url} target="_blank" rel="noopener noreferrer">
                  <Linkedin size={13} />
                  <span>Firm LinkedIn</span>
                </a>
              )}
              {contactPageUrl && (
                <a className="social-pill" href={contactPageUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} />
                  <span>Contact Page</span>
                </a>
              )}
              {websiteOk && (
                <a className="social-pill" href={lead.official_website} target="_blank" rel="noopener noreferrer">
                  <Globe size={13} />
                  <span>Website</span>
                </a>
              )}
              {!contactLinkedinOk && !companyLinkedinOk && !contactPageUrl && !websiteOk && (
                <span className="social-pill muted">No public links</span>
              )}
            </div>
          </section>

          {/* Contact Info */}
          <section className="drawer-section" data-tab-panel="contact">
            <h3>Contact Details</h3>
            <DetailPairs
              pairs={[
                ["Firm", lead.company_name],
                ["Name", lead.contact_person_name],
                ["Role", lead.designation],
                ["Priority", lead.contact_priority],
                ["Email", lead.official_email],
                ["Email Type", lead.email_type],
                ["Phone", lead.public_phone],
                ["Email Source", lead.email_source_url],
              ]}
            />
          </section>

          {/* Other Contacts */}
          {siblings.length > 0 && (
            <section className="drawer-section" data-tab-panel="contact">
              <h3>Other Contacts Here</h3>
              <div className="siblings-list">
                {siblings.map((s) => (
                  <div
                    key={s.record_id}
                    className="sibling-item"
                    onClick={() => onSelectLead(s.record_id)}
                  >
                    <div>
                      <div className="cell-title">{s.contact_person_name || s.record_id}</div>
                      <div className="cell-sub">
                        {s.designation || ""} {s.official_email ? `· ${s.official_email}` : ""}
                      </div>
                    </div>
                    <span className="badge badge-neutral">{shortStatus(s.outreach_status)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Firm Profile */}
          <section className="drawer-section drawer-summary-card" data-tab-panel="profile">
            <h3>Firm Profile</h3>
            <div className="lead-tags" style={{ marginBottom: 12 }}>
              {getLeadTags(lead).map((tag) => (
                <span
                  key={tag}
                  className={`tag-chip${PRIORITY_TAGS.has(tag) ? " priority" : ""}`}
                >
                  {tag}
                </span>
              ))}
            </div>
            <DetailPairs
              pairs={[
                ["Category", [lead.primary_category, lead.secondary_category].filter(Boolean).join(" · ")],
                ["Focus", lead.investment_focus],
                ["Stage", lead.investment_stage],
                ["Sectors", lead.preferred_sectors],
                ["Interests", lead.investment_interest_areas],
                ["Ticket Size", ticket],
                ["Range", range],
                ["Regions", lead.geographic_preferences],
                ["Recent Activity", lead.activity_evidence],
                ["Evidence Link", lead.activity_evidence_url],
                ["Source", lead.source_url],
                ["Verified On", lead.last_verified_date],
                ["Remarks", lead.additional_remarks],
              ]}
            />
          </section>

          {/* History */}
          {showFollowup && (
            <section className="drawer-section">
              <h3>History</h3>
              <div className="timeline">
                {logs.length === 0 ? (
                  <div className="cell-sub">No follow-up activity logged yet.</div>
                ) : (
                  logs.map((l) => (
                    <div key={l.id} className="timeline-item">
                      <div className="timeline-meta">
                        <strong>{l.action_type}</strong> • {(l.created_at || "").replace("T", " ").slice(0, 19)}
                        {l.owner ? ` • Admin: ${l.owner}` : ""}
                        {l.next_follow_up_date ? ` • Next: ${l.next_follow_up_date}` : ""}
                      </div>
                      <div className="timeline-note">{l.note || ""}</div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>
      </aside>
    </>
  );
}
