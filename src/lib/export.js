import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { EXCEL_COLUMNS, todayStr } from "./constants";

function timestampTag() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export function exportToExcel(rows) {
  const headers = EXCEL_COLUMNS.map(([label]) => label);
  const data = rows.map((r) => EXCEL_COLUMNS.map(([, key]) => r[key] || ""));
  const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Investor Leads");
  XLSX.writeFile(wb, `investor_leads_${timestampTag()}.xlsx`);
}

export function exportToCsv(rows) {
  const escapeCsv = (val) => {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers = EXCEL_COLUMNS.map(([label]) => escapeCsv(label)).join(",");
  const lines = rows.map((r) =>
    EXCEL_COLUMNS.map(([, key]) => escapeCsv(r[key] || "")).join(",")
  );
  const blob = new Blob([[headers, ...lines].join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `investor_leads_${timestampTag()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToPdf(rows, scopeLabel) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFontSize(14);
  doc.text("Investor Leads Report", 14, 14);
  doc.setFontSize(9);
  doc.text(
    `Generated: ${todayStr()}   |   Total Leads: ${rows.length}   |   Scope: ${scopeLabel}`,
    14,
    20
  );

  const head = [["ID", "Firm", "Country / City", "Category", "Contact", "Email / Phone", "Status", "Next", "Admin"]];
  const body = rows.map((r) => [
    r.record_id || "",
    r.company_name || "",
    [r.country, r.city].filter(Boolean).join(", "),
    r.primary_category || "",
    [r.contact_person_name, r.designation].filter(Boolean).join(" - "),
    r.official_email || r.public_phone || r.email_type || "",
    r.outreach_status || "",
    r.next_follow_up_date || "",
    r.marketing_owner || "",
  ]);

  autoTable(doc, {
    head,
    body,
    startY: 24,
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
  });

  doc.save(`investor_leads_${timestampTag()}.pdf`);
}
