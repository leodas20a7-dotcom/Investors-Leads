import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import SearchableSelect from "./SearchableSelect";
import { ALLOWED_STATUSES, PRIORITY_TAGS, getLeadTags, isUrl, shortStatus } from "../lib/constants";

function DetailPairs({ pairs }) {
  return (
    <div className="detail-grid">
      {pairs.map(([label, value]) => (
        <div key={label} style={{ display: "contents" }}>
          <div className="detail-label">{label}</div>
          <div className="detail-value">
            {!value ? (
              <span style={{ color: "var(--text-muted)" }}>—</span>
            ) : isUrl(value) ? (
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

  const ticket = [lead.currency, lead.typical_ticket_size].filter(Boolean).join(" ");
  const range =
    lead.min_investment_amount || lead.max_investment_amount
      ? `${lead.min_investment_amount || "?"} – ${lead.max_investment_amount || "?"}`
      : "";

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" data-mobile-tab={mobileTab}>
        <div className="drawer-header">
          <div>
            <div className="drawer-badges">
              <span className="badge badge-neutral">{lead.record_id}</span>
              <span className={`badge ${verClass}`}>
                {lead.verification_status || "Unknown"}
              </span>
              <span className="badge badge-outline">
                {[lead.city, lead.country].filter(Boolean).join(", ")}
              </span>
            </div>
            <h2>{lead.company_name}</h2>
            <p className="drawer-subtitle">
              {[lead.primary_category, lead.secondary_category].filter(Boolean).join(" • ")}
            </p>
          </div>
          <div className="drawer-header-actions">
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
              &times;
            </button>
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

          {/* Contact Info */}
          <section className="drawer-section" data-tab-panel="contact">
            <div className="section-head-row">
              <h3>Contact Info</h3>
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
            </div>
            <DetailPairs
              pairs={[
                ["Name", lead.contact_person_name],
                ["Role", lead.designation],
                ["Priority", lead.contact_priority],
                ["Email", lead.official_email],
                ["Email Type", lead.email_type],
                ["Contact Page", lead.contact_page_url],
                ["Email Source", lead.email_source_url],
                ["Phone", lead.public_phone],
                ["LinkedIn", lead.contact_linkedin_url],
                ["Website", lead.official_website],
                ["Firm LinkedIn", lead.company_linkedin_url],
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
                        {s.designation || ""} • {s.official_email || "No email"}
                      </div>
                    </div>
                    <span className="badge badge-neutral">{shortStatus(s.outreach_status)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Firm Profile */}
          <section className="drawer-section" data-tab-panel="profile">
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
