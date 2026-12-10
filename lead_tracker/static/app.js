const state = {
  meta: null,
  leads: [],
  currentLeadId: null,
  filters: {
    q: "",
    country: "",
    category: "",
    status: "",
    verification: "",
    owner: "",
    contact_ready: "",
    reminder: "",
    sort: "record_id",
    order: "asc",
  },
};

const CLOSED_STATUSES = new Set(["Not Interested"]);

const STATUS_LABELS = {
  "Ready for Outreach": "Ready",
  "Contacted": "Contacted",
  "Email Sent": "Sent",
  "Follow-up Required": "Follow-up",
  "Replied": "Replied",
  "Meeting Scheduled": "Meeting",
  "Interested": "Interested",
  "Not Interested": "Not Interested",
  "No Response": "No Reply",
};

function shortStatus(status) {
  return STATUS_LABELS[status] || status;
}

// Reusable Searchable Dropdown (enhances any <select> with live search & keyboard nav)
let activeDropdownMenu = null;
let activeDropdownBtn = null;

function closeActiveDropdown() {
  if (activeDropdownMenu) {
    activeDropdownMenu.remove();
    activeDropdownMenu = null;
  }
  if (activeDropdownBtn) {
    activeDropdownBtn.classList.remove("open");
    activeDropdownBtn = null;
  }
}

function syncSelectUI(selectEl) {
  if (!selectEl || !selectEl._ssBtn) return;
  const opt = selectEl.options[selectEl.selectedIndex];
  const labelEl = selectEl._ssBtn.querySelector(".ss-btn-label");
  labelEl.textContent = opt ? opt.text : "";
  labelEl.classList.toggle("placeholder", !selectEl.value);
}

function enhanceSelect(selectEl, { inline = false } = {}) {
  if (!selectEl) return;
  if (selectEl._ssWrap) {
    syncSelectUI(selectEl);
    return;
  }

  selectEl.classList.add("ss-native-hidden");
  const wrap = document.createElement("div");
  wrap.className = `ss-wrap${inline ? " ss-inline" : ""}`;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ss-btn";
  btn.innerHTML = `<span class="ss-btn-label"></span><span class="ss-chevron">&#9662;</span>`;
  wrap.appendChild(btn);

  selectEl.parentNode.insertBefore(wrap, selectEl.nextSibling);
  selectEl._ssWrap = wrap;
  selectEl._ssBtn = btn;
  syncSelectUI(selectEl);

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const wasOpen = activeDropdownBtn === btn;
    closeActiveDropdown();
    if (wasOpen) return;

    const menu = document.createElement("div");
    menu.className = "ss-menu";

    const searchWrap = document.createElement("div");
    searchWrap.className = "ss-search-wrap";
    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "ss-search";
    searchInput.placeholder = "Type to search...";
    searchWrap.appendChild(searchInput);

    const listEl = document.createElement("div");
    listEl.className = "ss-options";

    menu.appendChild(searchWrap);
    menu.appendChild(listEl);
    document.body.appendChild(menu);

    activeDropdownMenu = menu;
    activeDropdownBtn = btn;
    btn.classList.add("open");

    // Position cleanly within viewport
    const rect = btn.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, 200);
    const left = Math.min(rect.left, window.innerWidth - menuWidth - 12);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 260 && rect.top > spaceBelow;
    menu.style.width = `${menuWidth}px`;
    menu.style.left = `${Math.max(8, left)}px`;
    if (openUp) {
      menu.style.bottom = `${window.innerHeight - rect.top + 4}px`;
    } else {
      menu.style.top = `${rect.bottom + 4}px`;
    }

    let focusedIdx = -1;
    const allOpts = Array.from(selectEl.options).map((o) => ({
      value: o.value,
      text: o.text,
    }));

    function renderOptions(query = "") {
      const q = query.trim().toLowerCase();
      const filtered = q
        ? allOpts.filter((o) => o.text.toLowerCase().includes(q))
        : allOpts;

      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="ss-empty">No matches</div>`;
        focusedIdx = -1;
        return;
      }

      listEl.innerHTML = filtered
        .map((o, i) => {
          const isSel = o.value === selectEl.value;
          const isFoc = i === focusedIdx;
          return `<div class="ss-option ${isSel ? "selected" : ""} ${isFoc ? "focused" : ""}" data-val="${escapeHtml(o.value)}">
            <span>${escapeHtml(o.text)}</span>
            ${isSel ? "<span>&#10003;</span>" : ""}
          </div>`;
        })
        .join("");
    }

    function selectValue(val) {
      if (selectEl.value !== val) {
        selectEl.value = val;
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
      }
      syncSelectUI(selectEl);
      closeActiveDropdown();
    }

    listEl.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const optEl = ev.target.closest(".ss-option");
      if (optEl) selectValue(optEl.dataset.val);
    });

    searchInput.addEventListener("input", () => {
      focusedIdx = 0;
      renderOptions(searchInput.value);
    });

    searchInput.addEventListener("keydown", (ev) => {
      const items = listEl.querySelectorAll(".ss-option");
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        focusedIdx = Math.min(focusedIdx + 1, items.length - 1);
        renderOptions(searchInput.value);
        items[focusedIdx]?.scrollIntoView({ block: "nearest" });
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        focusedIdx = Math.max(focusedIdx - 1, 0);
        renderOptions(searchInput.value);
        items[focusedIdx]?.scrollIntoView({ block: "nearest" });
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        const target = items[focusedIdx >= 0 ? focusedIdx : 0];
        if (target) selectValue(target.dataset.val);
      } else if (ev.key === "Escape") {
        closeActiveDropdown();
      }
    });

    menu.addEventListener("click", (ev) => ev.stopPropagation());
    renderOptions();
    searchInput.focus();
  });
}

document.addEventListener("click", closeActiveDropdown);
window.addEventListener("resize", closeActiveDropdown);

const els = {
  headerSubtitle: document.getElementById("headerSubtitle"),
  kpiTotal: document.getElementById("kpiTotal"),
  kpiOrgs: document.getElementById("kpiOrgs"),
  kpiOverdue: document.getElementById("kpiOverdue"),
  kpiDueToday: document.getElementById("kpiDueToday"),
  kpiTodayDate: document.getElementById("kpiTodayDate"),
  kpiUpcoming: document.getElementById("kpiUpcoming"),
  kpiContactReady: document.getElementById("kpiContactReady"),
  statusBar: document.getElementById("statusBar"),
  searchInput: document.getElementById("searchInput"),
  countryFilter: document.getElementById("countryFilter"),
  categoryFilter: document.getElementById("categoryFilter"),
  statusFilter: document.getElementById("statusFilter"),
  verificationFilter: document.getElementById("verificationFilter"),
  ownerFilter: document.getElementById("ownerFilter"),
  contactReadyToggle: document.getElementById("contactReadyToggle"),
  clearFiltersBtn: document.getElementById("clearFiltersBtn"),
  resultsCount: document.getElementById("resultsCount"),
  activeFilterSummary: document.getElementById("activeFilterSummary"),
  mobileFiltersToggle: document.getElementById("mobileFiltersToggle"),
  mobileFiltersCount: document.getElementById("mobileFiltersCount"),
  filtersAdvanced: document.getElementById("filtersAdvanced"),
  leadsTableBody: document.getElementById("leadsTableBody"),
  leadsCards: document.getElementById("leadsCards"),
  downloadBtn: document.getElementById("downloadBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  downloadBackdrop: document.getElementById("downloadBackdrop"),
  downloadModal: document.getElementById("downloadModal"),
  closeDownloadBtn: document.getElementById("closeDownloadBtn"),
  downloadFilterPanel: document.getElementById("downloadFilterPanel"),
  copyViewFiltersBtn: document.getElementById("copyViewFiltersBtn"),
  dlCountry: document.getElementById("dlCountry"),
  dlCategory: document.getElementById("dlCategory"),
  dlStatus: document.getElementById("dlStatus"),
  dlVerification: document.getElementById("dlVerification"),
  dlReminder: document.getElementById("dlReminder"),
  dlSearch: document.getElementById("dlSearch"),
  dlContactReady: document.getElementById("dlContactReady"),
  downloadPreviewCount: document.getElementById("downloadPreviewCount"),
  dlXlsxBtn: document.getElementById("dlXlsxBtn"),
  dlPdfBtn: document.getElementById("dlPdfBtn"),
  dlCsvBtn: document.getElementById("dlCsvBtn"),
  loadingScreen: document.getElementById("loadingScreen"),
  loadingMessage: document.getElementById("loadingMessage"),
  excludedBtn: document.getElementById("excludedBtn"),
  excludedCountBadge: document.getElementById("excludedCountBadge"),
  suggestedRouteSection: document.getElementById("suggestedRouteSection"),
  suggestedRouteText: document.getElementById("suggestedRouteText"),
  excludedBackdrop: document.getElementById("excludedBackdrop"),
  excludedModal: document.getElementById("excludedModal"),
  closeExcludedBtn: document.getElementById("closeExcludedBtn"),
  excludedSearchInput: document.getElementById("excludedSearchInput"),
  excludedCountryFilter: document.getElementById("excludedCountryFilter"),
  excludedTableBody: document.getElementById("excludedTableBody"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  leadDrawer: document.getElementById("leadDrawer"),
  mobileDrawerTabs: document.getElementById("mobileDrawerTabs"),
  closeDrawerBtn: document.getElementById("closeDrawerBtn"),
  drawerRecordId: document.getElementById("drawerRecordId"),
  drawerVerification: document.getElementById("drawerVerification"),
  drawerCountry: document.getElementById("drawerCountry"),
  drawerCompanyName: document.getElementById("drawerCompanyName"),
  drawerCategory: document.getElementById("drawerCategory"),
  editStatus: document.getElementById("editStatus"),
  editOwner: document.getElementById("editOwner"),
  ownersDatalist: document.getElementById("ownersDatalist"),
  editFirstContacted: document.getElementById("editFirstContacted"),
  editLastFollowup: document.getElementById("editLastFollowup"),
  editNextFollowup: document.getElementById("editNextFollowup"),
  clearNextDateBtn: document.getElementById("clearNextDateBtn"),
  editNotes: document.getElementById("editNotes"),
  saveLeadBtn: document.getElementById("saveLeadBtn"),
  logActionType: document.getElementById("logActionType"),
  logNoteInput: document.getElementById("logNoteInput"),
  addLogBtn: document.getElementById("addLogBtn"),
  drawerContactDetails: document.getElementById("drawerContactDetails"),
  siblingsSection: document.getElementById("siblingsSection"),
  drawerSiblings: document.getElementById("drawerSiblings"),
  drawerInvestmentProfile: document.getElementById("drawerInvestmentProfile"),
  drawerLogs: document.getElementById("drawerLogs"),
  toast: document.getElementById("toast"),
};

function escapeHtml(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    els.toast.classList.add("hidden");
  }, 2600);
}

function hasPublicEmail(email) {
  if (!email) return false;
  const low = email.trim().toLowerCase();
  return low !== "" && !["not publicly available", "none", "n/a", "contact form only"].includes(low);
}

function isUrl(val) {
  return typeof val === "string" && /^https?:\/\//i.test(val.trim());
}

function buildQueryParams() {
  const params = new URLSearchParams();
  Object.entries(state.filters).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  return params.toString();
}

function getFollowupBadge(lead) {
  const dt = lead.next_follow_up_date;
  if (!dt) return `<span class="cell-sub">—</span>`;
  if (CLOSED_STATUSES.has(lead.outreach_status)) {
    return `<span class="badge badge-neutral">${escapeHtml(dt)}</span>`;
  }
  const today = state.meta?.today || new Date().toISOString().slice(0, 10);
  if (dt < today) {
    return `<span class="badge badge-danger">Overdue · ${escapeHtml(dt)}</span>`;
  }
  if (dt === today) {
    return `<span class="badge badge-warning">Today · ${escapeHtml(dt)}</span>`;
  }
  return `<span class="badge badge-info">${escapeHtml(dt)}</span>`;
}

function getVerificationBadgeClass(status) {
  if (status === "Verified") return "badge-success";
  if (status === "Partially Verified") return "badge-warning";
  return "badge-neutral";
}

async function fetchMeta() {
  const res = await fetch("/api/meta");
  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }
  state.meta = await res.json();
  renderMeta();
}

async function fetchLeads() {
  const qs = buildQueryParams();
  const res = await fetch(`/api/leads?${qs}`);
  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }
  const data = await res.json();
  state.leads = data.leads || [];
  renderTable();
}

function populateSelect(selectEl, items, defaultLabel, currentVal) {
  const options = [`<option value="">${escapeHtml(defaultLabel)}</option>`];
  items.forEach((item) => {
    const val = typeof item === "string" ? item : item.value;
    const label = typeof item === "string" ? item : item.label;
    const selected = val === currentVal ? "selected" : "";
    options.push(`<option value="${escapeHtml(val)}" ${selected}>${escapeHtml(label)}</option>`);
  });
  selectEl.innerHTML = options.join("");
  syncSelectUI(selectEl);
}

function renderMeta() {
  const { counts, countries, categories, statuses, verifications, owners, today } = state.meta;
  els.headerSubtitle.textContent = `${counts.total} contacts · ${counts.organisations} firms · ${countries.length} countries`;
  els.kpiTotal.textContent = counts.total;
  els.kpiOrgs.textContent = `${counts.organisations} firms`;
  els.kpiOverdue.textContent = counts.overdue;
  els.kpiDueToday.textContent = counts.due_today;
  els.kpiTodayDate.textContent = today;
  els.kpiUpcoming.textContent = counts.upcoming;
  els.kpiContactReady.textContent = counts.contact_ready;
  els.excludedCountBadge.textContent = counts.excluded ?? 0;

  document.querySelector('[data-reminder="overdue"]').classList.toggle("has-items", counts.overdue > 0);
  document.querySelector('[data-reminder="due_today"]').classList.toggle("has-items", counts.due_today > 0);

  // Sync KPI active state
  document.querySelectorAll(".kpi-card").forEach((card) => {
    const rem = card.dataset.reminder || "";
    const cr = card.dataset.contactReady || "";
    const isAll = !rem && !cr && !state.filters.reminder && !state.filters.contact_ready;
    const isMatch = (rem && state.filters.reminder === rem) || (cr && state.filters.contact_ready === cr);
    card.classList.toggle("active", Boolean(isAll || isMatch));
  });

  // Status pipeline pills
  const pills = [
    `<button class="status-pill ${state.filters.status === "" ? "active" : ""}" data-status="">
      All <span class="pill-count">${counts.total}</span>
    </button>`,
  ];
  statuses.forEach((st) => {
    const cnt = counts.by_status[st] || 0;
    if (cnt > 0 || ["Ready for Outreach", "Contacted", "Replied", "Meeting Scheduled", "Interested", "Not Interested"].includes(st)) {
      pills.push(
        `<button class="status-pill ${state.filters.status === st ? "active" : ""}" data-status="${escapeHtml(st)}">
          ${escapeHtml(shortStatus(st))} <span class="pill-count">${cnt}</span>
        </button>`
      );
    }
  });
  els.statusBar.innerHTML = pills.join("");

  populateSelect(
    els.countryFilter,
    countries.map((c) => ({ value: c.country, label: `${c.country} (${c.count})` })),
    "Country",
    state.filters.country
  );
  populateSelect(els.categoryFilter, categories, "Category", state.filters.category);
  populateSelect(
    els.statusFilter,
    statuses.map((st) => ({ value: st, label: shortStatus(st) })),
    "Status",
    state.filters.status
  );
  populateSelect(els.verificationFilter, verifications, "Verified", state.filters.verification);
  populateSelect(els.ownerFilter, owners, "Admin", state.filters.owner);

  els.editStatus.innerHTML = statuses
    .map((st) => `<option value="${escapeHtml(st)}">${escapeHtml(shortStatus(st))}</option>`)
    .join("");
  syncSelectUI(els.editStatus);
  els.ownersDatalist.innerHTML = owners
    .map((o) => `<option value="${escapeHtml(o)}"></option>`)
    .join("");
}

function renderTable() {
  els.resultsCount.textContent = `${state.leads.length} lead${state.leads.length === 1 ? "" : "s"}`;

  const activeParts = [];
  if (state.filters.reminder) activeParts.push(state.filters.reminder.replace("_", " "));
  if (state.filters.contact_ready) activeParts.push("Has Email");
  if (state.filters.country) activeParts.push(state.filters.country);
  if (state.filters.status) activeParts.push(shortStatus(state.filters.status));
  if (state.filters.q) activeParts.push(`"${state.filters.q}"`);
  els.activeFilterSummary.textContent = activeParts.join(" · ");

  if (state.leads.length === 0) {
    els.leadsTableBody.innerHTML = `<tr><td colspan="6" class="empty-state">No matching leads.</td></tr>`;
    els.leadsCards.innerHTML = `<div class="empty-state">No matching leads.</div>`;
    return;
  }

  const statuses = state.meta?.statuses || [];
  function renderInlineStatusSelect(lead) {
    const opts = statuses
      .map(
        (st) =>
          `<option value="${escapeHtml(st)}" ${st === lead.outreach_status ? "selected" : ""}>${escapeHtml(shortStatus(st))}</option>`
      )
      .join("");
    return `<select class="inline-status" data-record-id="${escapeHtml(lead.record_id)}">${opts}</select>`;
  }

  els.leadsTableBody.innerHTML = state.leads
    .map((lead) => {
      const emailOk = hasPublicEmail(lead.official_email);
      const contactUrl = lead.contact_page_url || (isUrl(lead.email_source_url) ? lead.email_source_url : "");
      const emailHtml = emailOk
        ? `<div class="email-row">
            <span class="email-text">${escapeHtml(lead.official_email)}</span>
            <button type="button" class="copy-btn" data-copy="${escapeHtml(lead.official_email)}">Copy</button>
          </div>`
        : contactUrl
        ? `<div class="email-row">
            <a class="tap-link" href="${escapeHtml(contactUrl)}" target="_blank" rel="noopener noreferrer">Contact Page &#8599;</a>
          </div>`
        : `<div class="cell-sub">${escapeHtml(lead.email_type || "No public email")}</div>`;

      return `
        <tr data-record-id="${escapeHtml(lead.record_id)}">
          <td>
            <div class="cell-title">${escapeHtml(lead.company_name)}</div>
            <div class="cell-sub">${escapeHtml(lead.primary_category || "")} · ${escapeHtml(lead.record_id)}</div>
          </td>
          <td>
            <div>${escapeHtml(lead.country || "")}</div>
            <div class="cell-sub">${escapeHtml(lead.city || "")}</div>
          </td>
          <td>
            <div class="cell-title">${escapeHtml(lead.contact_person_name || "—")}</div>
            <div class="cell-sub">${escapeHtml(lead.designation || "")}</div>
            ${emailHtml}
          </td>
          <td class="no-drawer">
            ${renderInlineStatusSelect(lead)}
          </td>
          <td>
            ${getFollowupBadge(lead)}
            ${lead.last_follow_up_date ? `<div class="cell-sub">Last: ${escapeHtml(lead.last_follow_up_date)}</div>` : ""}
          </td>
          <td>
            <div>${escapeHtml(lead.marketing_owner || "—")}</div>
            <div class="notes-preview" title="${escapeHtml(lead.marketing_notes || "")}">${escapeHtml(lead.marketing_notes || "")}</div>
          </td>
        </tr>
      `;
    })
    .join("");

  els.leadsCards.innerHTML = state.leads
    .map((lead) => {
      const emailOk = hasPublicEmail(lead.official_email);
      const contactUrl = lead.contact_page_url || (isUrl(lead.email_source_url) ? lead.email_source_url : "");
      const hasPhone = lead.public_phone && !["not publicly available", "none", "n/a"].includes(lead.public_phone.trim().toLowerCase());
      const loc = [lead.city, lead.country].filter(Boolean).join(", ");
      return `
        <article class="lead-card" data-record-id="${escapeHtml(lead.record_id)}">
          <div class="lead-card-top">
            <div>
              <div class="cell-title">${escapeHtml(lead.company_name)}</div>
              <div class="lead-card-meta">${escapeHtml(lead.primary_category || "")} · ${escapeHtml(loc)}</div>
            </div>
            <span class="badge badge-neutral">${escapeHtml(lead.record_id)}</span>
          </div>
          <div class="lead-card-contact">
            <strong>${escapeHtml(lead.contact_person_name || "—")}</strong>
            ${lead.designation ? `<span class="cell-sub"> · ${escapeHtml(lead.designation)}</span>` : ""}
          </div>
          <div class="lead-card-links no-drawer">
            ${
              emailOk
                ? `<a class="tap-link" href="mailto:${escapeHtml(lead.official_email)}">${escapeHtml(lead.official_email)}</a>
                   <button type="button" class="copy-btn" data-copy="${escapeHtml(lead.official_email)}">Copy</button>`
                : contactUrl
                ? `<a class="tap-link" href="${escapeHtml(contactUrl)}" target="_blank" rel="noopener noreferrer">Contact Page &#8599;</a>`
                : `<span class="cell-sub">${escapeHtml(lead.email_type || "No public email")}</span>`
            }
            ${hasPhone ? `<a class="tap-link" href="tel:${escapeHtml(lead.public_phone)}">Call</a>` : ""}
          </div>
          <div class="lead-card-actions">
            <div class="no-drawer">${renderInlineStatusSelect(lead)}</div>
            <div>${getFollowupBadge(lead)}</div>
          </div>
          ${
            lead.marketing_owner || lead.marketing_notes
              ? `<div class="lead-card-meta">${lead.marketing_owner ? `Admin: ${escapeHtml(lead.marketing_owner)}` : ""}${lead.marketing_owner && lead.marketing_notes ? " · " : ""}${escapeHtml(lead.marketing_notes || "")}</div>`
              : ""
          }
        </article>
      `;
    })
    .join("");

  const activeFilterCount = [
    state.filters.country,
    state.filters.category,
    state.filters.status,
    state.filters.verification,
    state.filters.owner,
    state.filters.contact_ready,
  ].filter(Boolean).length;
  els.mobileFiltersCount.textContent = activeFilterCount ? `(${activeFilterCount})` : "";

  document.querySelectorAll(".inline-status").forEach((sel) => {
    enhanceSelect(sel, { inline: true });
  });
}

function renderDetailPairs(container, pairs) {
  container.innerHTML = pairs
    .map(([label, value]) => {
      let rendered = `<span style="color: var(--text-muted)">—</span>`;
      if (value) {
        if (isUrl(value)) {
          rendered = `<a href="${escapeHtml(value)}" target="_blank" rel="noopener noreferrer">${escapeHtml(value)}</a>`;
        } else {
          rendered = escapeHtml(value);
        }
      }
      return `<div class="detail-label">${escapeHtml(label)}</div><div class="detail-value">${rendered}</div>`;
    })
    .join("");
}

async function openLeadDrawer(recordId) {
  state.currentLeadId = recordId;
  const res = await fetch(`/api/leads/${encodeURIComponent(recordId)}`);
  if (!res.ok) {
    showToast("Could not load lead details.");
    return;
  }
  const { lead, logs, sibling_contacts } = await res.json();

  els.drawerRecordId.textContent = lead.record_id;
  els.drawerVerification.textContent = lead.verification_status || "Unknown";
  els.drawerVerification.className = `badge ${getVerificationBadgeClass(lead.verification_status)}`;
  els.drawerCountry.textContent = [lead.city, lead.country].filter(Boolean).join(", ");
  els.drawerCompanyName.textContent = lead.company_name;
  els.drawerCategory.textContent = [lead.primary_category, lead.secondary_category].filter(Boolean).join(" • ");

  els.editStatus.value = lead.outreach_status || "Ready for Outreach";
  syncSelectUI(els.editStatus);
  els.editOwner.value = lead.marketing_owner || "";
  els.editFirstContacted.value = lead.date_first_contacted || "";
  els.editLastFollowup.value = lead.last_follow_up_date || "";
  els.editNextFollowup.value = lead.next_follow_up_date || "";
  els.editNotes.value = lead.marketing_notes || "";
  els.logNoteInput.value = "";

  if (lead.suggested_route) {
    els.suggestedRouteSection.classList.remove("hidden");
    els.suggestedRouteText.textContent = lead.suggested_route;
  } else {
    els.suggestedRouteSection.classList.add("hidden");
    els.suggestedRouteText.textContent = "";
  }

  renderDetailPairs(els.drawerContactDetails, [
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
  ]);

  if (sibling_contacts && sibling_contacts.length > 0) {
    els.siblingsSection.classList.remove("hidden");
    els.drawerSiblings.innerHTML = sibling_contacts
      .map(
        (s) => `
        <div class="sibling-item" data-sibling-id="${escapeHtml(s.record_id)}">
          <div>
            <div class="cell-title">${escapeHtml(s.contact_person_name || s.record_id)}</div>
            <div class="cell-sub">${escapeHtml(s.designation || "")} • ${escapeHtml(s.official_email || "No email")}</div>
          </div>
          <span class="badge badge-neutral">${escapeHtml(s.outreach_status)}</span>
        </div>
      `
      )
      .join("");
  } else {
    els.siblingsSection.classList.add("hidden");
  }

  const ticket = [lead.currency, lead.typical_ticket_size].filter(Boolean).join(" ");
  const range =
    lead.min_investment_amount || lead.max_investment_amount
      ? `${lead.min_investment_amount || "?"} – ${lead.max_investment_amount || "?"}`
      : "";

  renderDetailPairs(els.drawerInvestmentProfile, [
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
  ]);

  renderLogs(logs);

  setMobileDrawerTab("contact");
  els.drawerBackdrop.classList.remove("hidden");
  els.leadDrawer.classList.remove("hidden");
  els.leadDrawer.setAttribute("aria-hidden", "false");
}

function renderLogs(logs) {
  if (!logs || logs.length === 0) {
    els.drawerLogs.innerHTML = `<div class="cell-sub">No follow-up activity logged yet.</div>`;
    return;
  }
  els.drawerLogs.innerHTML = logs
    .map(
      (l) => `
      <div class="timeline-item">
        <div class="timeline-meta">
          <strong>${escapeHtml(l.action_type)}</strong>
          • ${escapeHtml((l.created_at || "").replace("T", " "))}
          ${l.owner ? ` • Admin: ${escapeHtml(l.owner)}` : ""}
          ${l.next_follow_up_date ? ` • Next: ${escapeHtml(l.next_follow_up_date)}` : ""}
        </div>
        <div class="timeline-note">${escapeHtml(l.note || "")}</div>
      </div>
    `
    )
    .join("");
}

function setMobileDrawerTab(tab) {
  els.leadDrawer.dataset.mobileTab = tab;
  els.mobileDrawerTabs.querySelectorAll(".drawer-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.drawerTab === tab);
  });
}

els.mobileDrawerTabs.addEventListener("click", (e) => {
  const btn = e.target.closest(".drawer-tab");
  if (btn) setMobileDrawerTab(btn.dataset.drawerTab);
});

function closeDrawer() {
  state.currentLeadId = null;
  els.drawerBackdrop.classList.add("hidden");
  els.leadDrawer.classList.add("hidden");
  els.leadDrawer.setAttribute("aria-hidden", "true");
}

async function patchLead(recordId, payload, refreshDrawer = false) {
  const res = await fetch(`/api/leads/${encodeURIComponent(recordId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    showToast(err.error || "Failed to update lead");
    return;
  }
  const data = await res.json();
  showToast(`Saved ${recordId}`);
  await Promise.all([fetchMeta(), fetchLeads()]);
  if (refreshDrawer && state.currentLeadId === recordId) {
    els.editFirstContacted.value = data.lead.date_first_contacted || "";
    els.editLastFollowup.value = data.lead.last_follow_up_date || "";
    renderLogs(data.logs);
  }
}

// Event Listeners
let searchTimer = null;
els.searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.filters.q = els.searchInput.value.trim();
    fetchLeads();
  }, 200);
});

[
  ["countryFilter", "country"],
  ["categoryFilter", "category"],
  ["statusFilter", "status"],
  ["verificationFilter", "verification"],
  ["ownerFilter", "owner"],
].forEach(([elId, filterKey]) => {
  els[elId].addEventListener("change", () => {
    state.filters[filterKey] = els[elId].value;
    if (filterKey === "status") renderMeta();
    fetchLeads();
  });
});

els.contactReadyToggle.addEventListener("change", () => {
  state.filters.contact_ready = els.contactReadyToggle.checked ? "1" : "";
  renderMeta();
  fetchLeads();
});

els.clearFiltersBtn.addEventListener("click", () => {
  state.filters = {
    ...state.filters,
    q: "",
    country: "",
    category: "",
    status: "",
    verification: "",
    owner: "",
    contact_ready: "",
    reminder: "",
  };
  els.searchInput.value = "";
  els.contactReadyToggle.checked = false;
  renderMeta();
  fetchLeads();
});

document.querySelectorAll(".kpi-card").forEach((card) => {
  card.addEventListener("click", () => {
    state.filters.reminder = card.dataset.reminder || "";
    state.filters.contact_ready = card.dataset.contactReady || "";
    els.contactReadyToggle.checked = state.filters.contact_ready === "1";
    renderMeta();
    fetchLeads();
  });
});

els.statusBar.addEventListener("click", (e) => {
  const pill = e.target.closest(".status-pill");
  if (!pill) return;
  state.filters.status = pill.dataset.status || "";
  els.statusFilter.value = state.filters.status;
  renderMeta();
  fetchLeads();
});

document.querySelectorAll("th.sortable").forEach((th) => {
  th.addEventListener("click", () => {
    const col = th.dataset.sort;
    if (state.filters.sort === col) {
      state.filters.order = state.filters.order === "asc" ? "desc" : "asc";
    } else {
      state.filters.sort = col;
      state.filters.order = "asc";
    }
    fetchLeads();
  });
});

els.leadsTableBody.addEventListener("click", (e) => {
  const copyBtn = e.target.closest(".copy-btn");
  if (copyBtn) {
    e.stopPropagation();
    navigator.clipboard.writeText(copyBtn.dataset.copy).then(() => {
      showToast(`Copied ${copyBtn.dataset.copy}`);
    });
    return;
  }
  if (e.target.closest(".no-drawer")) return;
  const row = e.target.closest("tr[data-record-id]");
  if (row) openLeadDrawer(row.dataset.recordId);
});

els.leadsTableBody.addEventListener("change", (e) => {
  const sel = e.target.closest(".inline-status");
  if (!sel) return;
  patchLead(sel.dataset.recordId, { outreach_status: sel.value });
});

els.leadsCards.addEventListener("click", (e) => {
  const copyBtn = e.target.closest(".copy-btn");
  if (copyBtn) {
    e.stopPropagation();
    navigator.clipboard.writeText(copyBtn.dataset.copy).then(() => {
      showToast(`Copied ${copyBtn.dataset.copy}`);
    });
    return;
  }
  if (e.target.closest(".no-drawer")) return;
  const card = e.target.closest(".lead-card[data-record-id]");
  if (card) openLeadDrawer(card.dataset.recordId);
});

els.leadsCards.addEventListener("change", (e) => {
  const sel = e.target.closest(".inline-status");
  if (!sel) return;
  patchLead(sel.dataset.recordId, { outreach_status: sel.value });
});

els.mobileFiltersToggle.addEventListener("click", () => {
  els.filtersAdvanced.classList.toggle("open");
});

els.closeDrawerBtn.addEventListener("click", closeDrawer);
els.drawerBackdrop.addEventListener("click", closeDrawer);

document.querySelectorAll("[data-add-days]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const days = parseInt(btn.dataset.addDays, 10);
    const d = new Date();
    d.setDate(d.getDate() + days);
    els.editNextFollowup.value = d.toISOString().slice(0, 10);
  });
});

els.clearNextDateBtn.addEventListener("click", () => {
  els.editNextFollowup.value = "";
});

els.saveLeadBtn.addEventListener("click", () => {
  if (!state.currentLeadId) return;
  patchLead(
    state.currentLeadId,
    {
      outreach_status: els.editStatus.value,
      marketing_owner: els.editOwner.value,
      date_first_contacted: els.editFirstContacted.value,
      last_follow_up_date: els.editLastFollowup.value,
      next_follow_up_date: els.editNextFollowup.value,
      marketing_notes: els.editNotes.value,
    },
    true
  );
});

els.addLogBtn.addEventListener("click", async () => {
  if (!state.currentLeadId) return;
  const note = els.logNoteInput.value.trim();
  if (!note) {
    showToast("Please enter a note to log.");
    return;
  }
  const res = await fetch(`/api/leads/${encodeURIComponent(state.currentLeadId)}/logs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action_type: els.logActionType.value,
      note,
      owner: els.editOwner.value.trim() || null,
      next_follow_up_date: els.editNextFollowup.value || null,
    }),
  });
  if (!res.ok) {
    showToast("Failed to log activity");
    return;
  }
  const data = await res.json();
  els.logNoteInput.value = "";
  els.editLastFollowup.value = data.lead.last_follow_up_date || "";
  renderLogs(data.logs);
  showToast("Activity logged");
  await Promise.all([fetchMeta(), fetchLeads()]);
});

els.drawerSiblings.addEventListener("click", (e) => {
  const item = e.target.closest("[data-sibling-id]");
  if (item) openLeadDrawer(item.dataset.siblingId);
});

let downloadScope = "all";

function buildDownloadQuery() {
  if (downloadScope === "all") return "";
  const params = new URLSearchParams();
  if (els.dlCountry.value) params.set("country", els.dlCountry.value);
  if (els.dlCategory.value) params.set("category", els.dlCategory.value);
  if (els.dlStatus.value) params.set("status", els.dlStatus.value);
  if (els.dlVerification.value) params.set("verification", els.dlVerification.value);
  if (els.dlReminder.value) params.set("reminder", els.dlReminder.value);
  if (els.dlSearch.value.trim()) params.set("q", els.dlSearch.value.trim());
  if (els.dlContactReady.checked) params.set("contact_ready", "1");
  return params.toString();
}

async function updateDownloadPreview() {
  if (downloadScope === "all") {
    const total = state.meta?.counts?.total ?? 0;
    els.downloadPreviewCount.textContent = `Ready: ${total} leads (Entire Database)`;
    return;
  }
  const qs = buildDownloadQuery();
  const res = await fetch(`/api/leads?${qs}`);
  const data = await res.json();
  els.downloadPreviewCount.textContent = `Ready: ${data.count} lead${data.count === 1 ? "" : "s"} (Filtered)`;
}

function setDownloadScope(scope) {
  downloadScope = scope;
  document.querySelectorAll(".scope-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.scope === scope);
  });
  els.downloadFilterPanel.classList.toggle("hidden", scope === "all");
  updateDownloadPreview();
}

function openDownloadModal() {
  if (state.meta) {
    const { countries, categories, statuses, verifications } = state.meta;
    populateSelect(
      els.dlCountry,
      countries.map((c) => ({ value: c.country, label: `${c.country} (${c.count})` })),
      "All Countries",
      els.dlCountry.value
    );
    populateSelect(els.dlCategory, categories, "All Categories", els.dlCategory.value);
    populateSelect(
      els.dlStatus,
      statuses.map((st) => ({ value: st, label: shortStatus(st) })),
      "All Statuses",
      els.dlStatus.value
    );
    populateSelect(els.dlVerification, verifications, "All", els.dlVerification.value);
  }
  const hasActive = Boolean(
    state.filters.q ||
      state.filters.country ||
      state.filters.category ||
      state.filters.status ||
      state.filters.verification ||
      state.filters.reminder ||
      state.filters.contact_ready
  );
  if (hasActive) {
    copyCurrentViewToDownload();
    setDownloadScope("filtered");
  } else {
    setDownloadScope("all");
  }
  els.downloadBackdrop.classList.remove("hidden");
  els.downloadModal.classList.remove("hidden");
}

function copyCurrentViewToDownload() {
  els.dlCountry.value = state.filters.country || "";
  els.dlCategory.value = state.filters.category || "";
  els.dlStatus.value = state.filters.status || "";
  els.dlVerification.value = state.filters.verification || "";
  els.dlReminder.value = state.filters.reminder || "";
  els.dlSearch.value = state.filters.q || "";
  els.dlContactReady.checked = state.filters.contact_ready === "1";
  [els.dlCountry, els.dlCategory, els.dlStatus, els.dlVerification, els.dlReminder].forEach(syncSelectUI);
  updateDownloadPreview();
}

function closeDownloadModal() {
  els.downloadBackdrop.classList.add("hidden");
  els.downloadModal.classList.add("hidden");
}

els.downloadBtn.addEventListener("click", openDownloadModal);
els.closeDownloadBtn.addEventListener("click", closeDownloadModal);
els.downloadBackdrop.addEventListener("click", closeDownloadModal);

document.querySelectorAll(".scope-tab").forEach((tab) => {
  tab.addEventListener("click", () => setDownloadScope(tab.dataset.scope));
});

els.copyViewFiltersBtn.addEventListener("click", copyCurrentViewToDownload);

[els.dlCountry, els.dlCategory, els.dlStatus, els.dlVerification, els.dlReminder, els.dlContactReady].forEach((el) => {
  el.addEventListener("change", updateDownloadPreview);
});
let dlSearchTimer = null;
els.dlSearch.addEventListener("input", () => {
  clearTimeout(dlSearchTimer);
  dlSearchTimer = setTimeout(updateDownloadPreview, 200);
});

els.dlXlsxBtn.addEventListener("click", () => {
  window.location.href = `/api/export/xlsx?${buildDownloadQuery()}`;
});
els.dlPdfBtn.addEventListener("click", () => {
  window.location.href = `/api/export/pdf?${buildDownloadQuery()}`;
});
els.dlCsvBtn.addEventListener("click", () => {
  window.location.href = `/api/export/csv?${buildDownloadQuery()}`;
});

els.logoutBtn.addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  window.location.href = "/login";
});

async function fetchExcluded() {
  const params = new URLSearchParams();
  const q = els.excludedSearchInput.value.trim();
  const c = els.excludedCountryFilter.value;
  if (q) params.set("q", q);
  if (c) params.set("country", c);
  const res = await fetch(`/api/excluded?${params.toString()}`);
  const data = await res.json();
  const rows = data.excluded || [];
  if (rows.length === 0) {
    els.excludedTableBody.innerHTML = `<tr><td colspan="4" class="empty-state">No excluded firms match.</td></tr>`;
    return;
  }
  els.excludedTableBody.innerHTML = rows
    .map((r) => {
      const site = isUrl(r.official_website)
        ? `<div class="cell-sub"><a href="${escapeHtml(r.official_website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.official_website)}</a></div>`
        : "";
      const ev = isUrl(r.evidence_url)
        ? `<div class="cell-sub"><a href="${escapeHtml(r.evidence_url)}" target="_blank" rel="noopener noreferrer">Evidence link</a></div>`
        : r.evidence_url
        ? `<div class="cell-sub">${escapeHtml(r.evidence_url)}</div>`
        : "";
      return `
        <tr>
          <td><div class="cell-title">${escapeHtml(r.organisation_name)}</div>${site}</td>
          <td>${escapeHtml(r.country || "")}</td>
          <td>${escapeHtml(r.category_considered || "")}</td>
          <td>
            <div class="cell-title">${escapeHtml(r.exclusion_reason || "")}</div>
            ${r.remarks ? `<div class="cell-sub">${escapeHtml(r.remarks)}</div>` : ""}
            ${ev}
          </td>
        </tr>
      `;
    })
    .join("");

  els.leadsTableBody.querySelectorAll(".inline-status").forEach((sel) => {
    enhanceSelect(sel, { inline: true });
  });
}

function openExcludedModal() {
  const countries = (state.meta?.countries || []).map((c) => c.country);
  populateSelect(els.excludedCountryFilter, countries, "Country", els.excludedCountryFilter.value);
  els.excludedBackdrop.classList.remove("hidden");
  els.excludedModal.classList.remove("hidden");
  fetchExcluded();
}

function closeExcludedModal() {
  els.excludedBackdrop.classList.add("hidden");
  els.excludedModal.classList.add("hidden");
}

els.excludedBtn.addEventListener("click", openExcludedModal);
els.closeExcludedBtn.addEventListener("click", closeExcludedModal);
els.excludedBackdrop.addEventListener("click", closeExcludedModal);
let excludedTimer = null;
els.excludedSearchInput.addEventListener("input", () => {
  clearTimeout(excludedTimer);
  excludedTimer = setTimeout(fetchExcluded, 200);
});
els.excludedCountryFilter.addEventListener("change", fetchExcluded);

function hideLoadingScreen() {
  if (!els.loadingScreen) return;
  els.loadingScreen.classList.add("fade-out");
  setTimeout(() => els.loadingScreen.classList.add("hidden"), 260);
}

// Initialize
(async function init() {
  [
    els.countryFilter,
    els.categoryFilter,
    els.statusFilter,
    els.verificationFilter,
    els.ownerFilter,
    els.editStatus,
    els.logActionType,
    els.excludedCountryFilter,
    els.dlCountry,
    els.dlCategory,
    els.dlStatus,
    els.dlVerification,
    els.dlReminder,
  ].forEach((sel) => enhanceSelect(sel));

  try {
    await fetchMeta();
    await fetchLeads();
  } catch (err) {
    showToast("Could not load leads. Please refresh.");
  } finally {
    hideLoadingScreen();
  }
})();
