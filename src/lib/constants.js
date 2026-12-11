export const ALLOWED_STATUSES = [
  "Ready for Outreach",
  "Contacted",
  "Email Sent",
  "Follow-up Required",
  "Replied",
  "Meeting Scheduled",
  "Interested",
  "Not Interested",
  "No Response",
];

export const STATUS_LABELS = {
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

export const ACTIVE_OUTREACH_STATUSES = new Set([
  "Contacted",
  "Email Sent",
  "Follow-up Required",
  "Replied",
  "Meeting Scheduled",
  "Interested",
]);

export const CLOSED_STATUSES = new Set(["Not Interested"]);

export function shortStatus(status) {
  return STATUS_LABELS[status] || status || "Ready";
}

export function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export function hasPublicEmail(email) {
  if (!email) return false;
  const low = email.trim().toLowerCase();
  return low !== "" && !["not publicly available", "none", "n/a", "contact form only"].includes(low);
}

export function isUrl(val) {
  return typeof val === "string" && /^https?:\/\//i.test(val.trim());
}

export const INTEREST_TAGS = [
  {
    name: "FMCG & Consumer",
    priority: true,
    pattern: /\b(fmcg|consumer|food|beverage|retail|retailtech|d2c|e-?commerce|ecommerce|brands)\b/i,
  },
  {
    name: "Agro & Trade",
    priority: true,
    pattern: /\b(agri\w*|agro\w*|agriculture|food|export|import|trade|commodit\w*|farming)\b/i,
  },
  {
    name: "Real Estate",
    priority: true,
    pattern: /\b(real estate|proptech|property|infrastructure|housing|urban)\b/i,
  },
  {
    name: "Logistics & Supply Chain",
    priority: false,
    pattern: /\b(logistics|supply chain|transport\w*|shipping|maritime|mobility)\b/i,
  },
  {
    name: "Manufacturing & Industrial",
    priority: false,
    pattern: /\b(manufacturing|industrial\w*|automation|hardware|automotive|mobility|defence|aerospace)\b/i,
  },
  {
    name: "Tech & AI",
    priority: false,
    pattern: /\b(ai|ml|software|saas|tech\w*|digital|cyber\w*|cloud|robotics|deep ?tech|semiconductor\w*)\b/i,
  },
  {
    name: "Fintech",
    priority: false,
    pattern: /\b(fintech|financial\w*|banking|insurance|insurtech|payments|credit)\b/i,
  },
  {
    name: "Healthcare",
    priority: false,
    pattern: /\b(health\w*|medtech|biotech|pharma\w*|life science\w*|medical)\b/i,
  },
  {
    name: "Climate & Energy",
    priority: false,
    pattern: /\b(climate|energy|renewables|clean ?tech|green|sustainability|esg|environment\w*)\b/i,
  },
  {
    name: "Multi-Sector",
    priority: false,
    pattern: /\b(multi-sector|sector-agnostic|all sectors|diversified|generalist)\b/i,
  },
];

export const PRIORITY_TAGS = new Set(
  INTEREST_TAGS.filter((t) => t.priority).map((t) => t.name)
);

export function getLeadTags(lead) {
  const raw = `${lead?.preferred_sectors || ""} ${lead?.investment_interest_areas || ""}`.toLowerCase();
  const cleaned = raw.replace(/except[^;.]*/g, "");
  const tags = INTEREST_TAGS.filter((t) => t.pattern.test(cleaned)).map((t) => t.name);
  return tags.length > 0 ? tags : ["Other"];
}

export const EXCEL_COLUMNS = [
  ["Record ID", "record_id"],
  ["Organisation ID", "organisation_id"],
  ["Company / Fund Name", "company_name"],
  ["Primary Category", "primary_category"],
  ["Secondary Category", "secondary_category"],
  ["Regulatory Registration", "regulatory_registration"],
  ["Country", "country"],
  ["City / Headquarters", "city"],
  ["Official Website", "official_website"],
  ["Company LinkedIn URL", "company_linkedin_url"],
  ["Investment Interest Areas", "investment_interest_areas"],
  ["Preferred Industries / Sectors", "preferred_sectors"],
  ["Investment Focus", "investment_focus"],
  ["Investment Stage", "investment_stage"],
  ["Currency", "currency"],
  ["Minimum Investment Amount", "min_investment_amount"],
  ["Maximum Investment Amount", "max_investment_amount"],
  ["Typical Investment Ticket Size", "typical_ticket_size"],
  ["Ticket Size Basis", "ticket_size_basis"],
  ["Ticket Size Source URL", "ticket_size_source_url"],
  ["Geographic Investment Preferences", "geographic_preferences"],
  ["Activity Evidence", "activity_evidence"],
  ["Activity Evidence URL", "activity_evidence_url"],
  ["Contact Person Name", "contact_person_name"],
  ["Designation", "designation"],
  ["Contact Priority", "contact_priority"],
  ["Official Business Email", "official_email"],
  ["Email Type", "email_type"],
  ["Email Source Level", "email_source_level"],
  ["Email Source URL", "email_source_url"],
  ["Public Business Phone Number", "public_phone"],
  ["Contact Person LinkedIn URL", "contact_linkedin_url"],
  ["Source URL", "source_url"],
  ["Information Verification Status", "verification_status"],
  ["Last Verified Date", "last_verified_date"],
  ["Verified By", "verified_by"],
  ["Additional Remarks", "additional_remarks"],
  ["Outreach Status", "outreach_status"],
  ["Date First Contacted", "date_first_contacted"],
  ["Last Follow-up Date", "last_follow_up_date"],
  ["Next Follow-up Date", "next_follow_up_date"],
  ["Marketing Owner", "marketing_owner"],
  ["Marketing Notes", "marketing_notes"],
];
