import { useMemo, useState } from "react";
import SearchableSelect from "./SearchableSelect";
import { isUrl } from "../lib/constants";

export default function ExcludedModal({ open, onClose, excluded, countries }) {
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const cLow = country.trim().toLowerCase();
    return excluded.filter((r) => {
      if (query) {
        const hay = [
          r.organisation_name,
          r.country,
          r.category_considered,
          r.exclusion_reason,
          r.remarks,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (cLow) {
        const cVal = (r.country || "").toLowerCase();
        const sVal = (r.source_file || "").toLowerCase();
        if (!cVal.includes(cLow) && !sVal.includes(cLow.replace(/\s+/g, "_"))) {
          return false;
        }
      }
      return true;
    });
  }, [excluded, q, country]);

  if (!open) return null;

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h2>Excluded Firms</h2>
            <p className="subtitle">Skipped during research so your team avoids duplicate work.</p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            &times;
          </button>
        </div>
        <div className="modal-toolbar">
          <input
            type="search"
            placeholder="Search firm, reason, or notes..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <SearchableSelect
            value={country}
            onChange={setCountry}
            options={[{ value: "", label: "Country" }, ...countries.map((c) => ({ value: c.country, label: c.country }))]}
            placeholder="Country"
          />
        </div>
        <div className="modal-body">
          <table>
            <thead>
              <tr>
                <th>Firm</th>
                <th>Country</th>
                <th>Category</th>
                <th>Why Excluded</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="empty-state">No excluded firms match.</td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id || r.organisation_name} style={{ cursor: "default" }}>
                    <td>
                      <div className="cell-title">{r.organisation_name}</div>
                      {isUrl(r.official_website) && (
                        <div className="cell-sub">
                          <a href={r.official_website} target="_blank" rel="noopener noreferrer">
                            {r.official_website}
                          </a>
                        </div>
                      )}
                    </td>
                    <td>{r.country || ""}</td>
                    <td>{r.category_considered || ""}</td>
                    <td>
                      <div className="cell-title">{r.exclusion_reason || ""}</div>
                      {r.remarks && <div className="cell-sub">{r.remarks}</div>}
                      {r.evidence_url &&
                        (isUrl(r.evidence_url) ? (
                          <div className="cell-sub">
                            <a href={r.evidence_url} target="_blank" rel="noopener noreferrer">
                              Evidence link
                            </a>
                          </div>
                        ) : (
                          <div className="cell-sub">{r.evidence_url}</div>
                        ))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
