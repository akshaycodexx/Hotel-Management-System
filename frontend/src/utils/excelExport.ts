import ExcelJS from "exceljs";
import type { BillingExportResponse } from "../api/reportApi";

// ─── Brand Theme Palette (Executive Navy + Crisp Accounting Grid) ────────────
const NAVY_BG = "1E3A8A";
const SUB_HEADER_BG = "DBEAFE";
const SECTION_BG = "EFF6FF";
const ZEBRA_BG = "F8FAFC";
const TOTAL_BG = "E2E8F0";
const BORDER_COLOR = "CBD5E1";
const DARK_TEXT = "0F172A";
const MUTED_TEXT = "475569";

const CURRENCY_FMT = '"₹"#,##0.00';
const INT_FMT = "#,##0";
const PCT_FMT = '0.0"%"';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: BORDER_COLOR } },
  left: { style: "thin", color: { argb: BORDER_COLOR } },
  bottom: { style: "thin", color: { argb: BORDER_COLOR } },
  right: { style: "thin", color: { argb: BORDER_COLOR } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "medium", color: { argb: NAVY_BG } },
  left: { style: "thin", color: { argb: BORDER_COLOR } },
  bottom: { style: "double", color: { argb: NAVY_BG } },
  right: { style: "thin", color: { argb: BORDER_COLOR } },
};

/**
 * OWASP CSV / Excel Formula Injection Defense:
 * Neutralize user-controlled strings beginning with =, +, -, @, tab, or CR.
 */
function safeText(val: unknown): string {
  const s = String(val ?? "").trim();
  if (!s) return "—";
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function safeNum(val: unknown): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function slugFilename(text: string): string {
  return text
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60);
}

function triggerXlsxDownload(buffer: ArrayBuffer, filename: string): void {
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function configurePrintLandscape(ws: ExcelJS.Worksheet, titleRowsEnd = 4): void {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.25,
      footer: 0.25,
    },
    printTitlesRow: `1:${titleRowsEnd}`,
  };
}

function addTitleBanner(
  ws: ExcelJS.Worksheet,
  colCount: number,
  restaurantName: string,
  subtitle: string,
  metaLine: string
): number {
  const lastCol = ws.getColumn(colCount).letter;

  ws.mergeCells(`A1:${lastCol}1`);
  const r1 = ws.getRow(1);
  r1.height = 28;
  const c1 = ws.getCell("A1");
  c1.value = safeText(restaurantName).toUpperCase();
  c1.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFF" } };
  c1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_BG } };
  c1.alignment = { vertical: "middle", horizontal: "center" };

  ws.mergeCells(`A2:${lastCol}2`);
  const r2 = ws.getRow(2);
  r2.height = 20;
  const c2 = ws.getCell("A2");
  c2.value = safeText(subtitle);
  c2.font = { name: "Calibri", size: 11, bold: true, color: { argb: NAVY_BG } };
  c2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUB_HEADER_BG } };
  c2.alignment = { vertical: "middle", horizontal: "center" };

  ws.mergeCells(`A3:${lastCol}3`);
  const r3 = ws.getRow(3);
  r3.height = 18;
  const c3 = ws.getCell("A3");
  c3.value = safeText(metaLine);
  c3.font = { name: "Calibri", size: 9.5, italic: true, color: { argb: MUTED_TEXT } };
  c3.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SECTION_BG } };
  c3.alignment = { vertical: "middle", horizontal: "center" };

  ws.getRow(4).height = 8; // clean spacer row
  return 5;
}

function addSectionTitle(ws: ExcelJS.Worksheet, rowIdx: number, colCount: number, title: string): number {
  const lastCol = ws.getColumn(colCount).letter;
  ws.mergeCells(`A${rowIdx}:${lastCol}${rowIdx}`);
  const row = ws.getRow(rowIdx);
  row.height = 22;
  const cell = ws.getCell(`A${rowIdx}`);
  cell.value = title;
  cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: NAVY_BG } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUB_HEADER_BG } };
  cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  cell.border = { bottom: { style: "medium", color: { argb: NAVY_BG } } };
  return rowIdx + 1;
}

function styleTableHeaderRow(row: ExcelJS.Row): void {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_BG } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function styleDataRow(row: ExcelJS.Row, isEven: boolean): void {
  row.height = 20;
  row.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, color: { argb: DARK_TEXT } };
    if (isEven) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_BG } };
    }
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: "middle" };
  });
}

function styleTotalRow(row: ExcelJS.Row): void {
  row.height = 23;
  row.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: DARK_TEXT } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } };
    cell.border = TOTAL_BORDER;
    cell.alignment = { vertical: "middle" };
  });
}

function addFooterStamp(ws: ExcelJS.Worksheet, rowIdx: number, colCount: number, stamp: string): void {
  const lastCol = ws.getColumn(colCount).letter;
  ws.mergeCells(`A${rowIdx}:${lastCol}${rowIdx}`);
  const row = ws.getRow(rowIdx);
  row.height = 18;
  const cell = ws.getCell(`A${rowIdx}`);
  cell.value = stamp;
  cell.font = { name: "Calibri", size: 9, italic: true, color: { argb: MUTED_TEXT } };
  cell.alignment = { vertical: "middle", horizontal: "center" };
}

function autoFitColumns(ws: ExcelJS.Worksheet, minWidth = 10, maxWidth = 42): void {
  ws.columns.forEach((col) => {
    let maxLen = minWidth;
    if (col.eachCell) {
      col.eachCell({ includeEmpty: false }, (cell) => {
        if (Number(cell.row) <= 3) return; // skip merged title banners
        const raw = cell.value;
        let len = 0;
        if (typeof raw === "number") {
          len = raw.toFixed(2).length + 4;
        } else if (raw && typeof raw === "object" && "formula" in raw) {
          len = 14;
        } else {
          len = String(raw ?? "").length + 2;
        }
        if (len > maxLen) maxLen = len;
      });
    }
    col.width = Math.min(maxWidth, Math.max(minWidth, maxLen + 2));
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. MASTER 5-SHEET CA-GRADE BILLING & HISTORY WORKBOOK (.xlsx)
// ═════════════════════════════════════════════════════════════════════════════

export async function exportBillingWorkbook(
  data: BillingExportResponse,
  filenamePrefix = "Billing_History"
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = data.meta.exported_by || "RestaurantMS";
  wb.created = new Date();
  wb.company = data.meta.restaurant.name;

  const rest = data.meta.restaurant;
  const restHeaderParts = [
    rest.name,
    rest.gst ? `GSTIN: ${rest.gst}` : "",
    rest.phone ? `Ph: ${rest.phone}` : "",
  ].filter(Boolean);
  const restTitle = restHeaderParts.join("  |  ");
  const metaLine = `${data.meta.filters_label}   •   Exported by ${data.meta.exported_by} (${data.meta.exported_role}) on ${data.meta.exported_at}`;
  const footerStamp = `Generated from RestaurantMS Live SQL Database  |  ${rest.name}  |  ${data.meta.filters_label}  |  ${data.meta.exported_at}`;

  // ─── SHEET 1: EXECUTIVE SUMMARY (KPIs + GSTR-1 Slabs + Modes + Source) ───
  const wsSum = wb.addWorksheet("Executive Summary", { views: [{ showGridLines: true }] });
  let r = addTitleBanner(
    wsSum,
    6,
    restTitle,
    "EXECUTIVE BILLING, TAX & COLLECTION SUMMARY",
    metaLine
  );

  // 1A. Financial KPIs
  r = addSectionTitle(wsSum, r, 6, "1. Financial Overview");
  const kpiHead = wsSum.getRow(r++);
  kpiHead.values = ["Metric", "Value", "Metric", "Value", "Metric", "Value"];
  styleTableHeaderRow(kpiHead);

  const s = data.summary;
  const kpiMatrix: Array<[string, number, string, string, number, string, string, number, string]> = [
    ["Total Bills", s.total_bills, INT_FMT, "Gross Subtotal", s.gross_subtotal, CURRENCY_FMT, "Paid Revenue", s.paid_revenue, CURRENCY_FMT],
    ["Paid Bills", s.paid_bills, INT_FMT, "Total Discount", s.total_discount, CURRENCY_FMT, "Unpaid Amount", s.unpaid_amount, CURRENCY_FMT],
    ["Unpaid Bills", s.unpaid_bills, INT_FMT, "Taxable Value", s.taxable_value, CURRENCY_FMT, "Net Grand Total", s.net_grand_total, CURRENCY_FMT],
    ["Total Items Sold", s.total_items_sold, INT_FMT, "Total GST (CGST+SGST)", s.total_gst, CURRENCY_FMT, "Average Bill Value", s.avg_bill_value, CURRENCY_FMT],
  ];

  kpiMatrix.forEach((km, idx) => {
    const row = wsSum.getRow(r++);
    row.values = [km[0], km[1], km[3], km[4], km[6], km[7]];
    styleDataRow(row, idx % 2 === 1);
    [1, 3, 5].forEach((ci) => {
      row.getCell(ci).font = { name: "Calibri", size: 10, bold: true, color: { argb: MUTED_TEXT } };
    });
    row.getCell(2).numFmt = km[2];
    row.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    row.getCell(4).numFmt = km[5];
    row.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
    row.getCell(6).numFmt = km[8];
    row.getCell(6).font = { name: "Calibri", size: 10.5, bold: true, color: { argb: NAVY_BG } };
    row.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
  });

  r += 1;

  // 1B. CA / GSTR-1 Ready GST Slab Breakdown
  r = addSectionTitle(wsSum, r, 6, "2. GST / Tax Filing Summary (CA / GSTR-1 Ready)");
  const gstHead = wsSum.getRow(r++);
  gstHead.values = ["GST Slab", "Rate (%)", "Taxable Value (₹)", "CGST (₹)", "SGST (₹)", "Total Tax (₹)"];
  styleTableHeaderRow(gstHead);

  const gstStart = r;
  if (data.gst_slabs.length === 0) {
    const emptyRow = wsSum.getRow(r++);
    emptyRow.values = ["No taxable items in selected period", 0, 0, 0, 0, 0];
    styleDataRow(emptyRow, false);
  } else {
    data.gst_slabs.forEach((g, idx) => {
      const row = wsSum.getRow(r++);
      row.values = [g.slab_label, g.gst_rate, g.taxable_value, g.cgst, g.sgst, g.total_tax];
      styleDataRow(row, idx % 2 === 1);
      row.getCell(2).numFmt = PCT_FMT;
      row.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
      [3, 4, 5, 6].forEach((ci) => {
        row.getCell(ci).numFmt = CURRENCY_FMT;
        row.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
      });
    });
  }
  const gstEnd = r - 1;
  const gstTot = wsSum.getRow(r++);
  gstTot.values = [
    "TOTAL GST SUMMARY",
    "",
    { formula: `SUM(C${gstStart}:C${gstEnd})` },
    { formula: `SUM(D${gstStart}:D${gstEnd})` },
    { formula: `SUM(E${gstStart}:E${gstEnd})` },
    { formula: `SUM(F${gstStart}:F${gstEnd})` },
  ];
  styleTotalRow(gstTot);
  [3, 4, 5, 6].forEach((ci) => {
    gstTot.getCell(ci).numFmt = CURRENCY_FMT;
    gstTot.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
  });

  r += 1;

  // 1C. Payment Mode Breakdown
  r = addSectionTitle(wsSum, r, 6, "3. Payment Mode Breakdown (Paid Collections)");
  const pmHead = wsSum.getRow(r++);
  pmHead.values = ["Payment Mode", "Paid Transactions", "Amount Collected (₹)", "% Share", "Status", "Remarks"];
  styleTableHeaderRow(pmHead);

  const pmStart = r;
  data.payment_breakdown.forEach((pm, idx) => {
    const row = wsSum.getRow(r++);
    row.values = [
      pm.method,
      pm.bills,
      pm.amount,
      pm.share_pct,
      "Reconciled",
      pm.method === "Cash" ? "Cash Drawer" : "Digital / Bank Settlement",
    ];
    styleDataRow(row, idx % 2 === 1);
    row.getCell(2).numFmt = INT_FMT;
    row.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
    row.getCell(3).numFmt = CURRENCY_FMT;
    row.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
    row.getCell(4).numFmt = PCT_FMT;
    row.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
  });
  const pmEnd = r - 1;
  const pmTot = wsSum.getRow(r++);
  pmTot.values = [
    "TOTAL PAID COLLECTION",
    { formula: `SUM(B${pmStart}:B${pmEnd})` },
    { formula: `SUM(C${pmStart}:C${pmEnd})` },
    100,
    "",
    "",
  ];
  styleTotalRow(pmTot);
  pmTot.getCell(2).numFmt = INT_FMT;
  pmTot.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
  pmTot.getCell(3).numFmt = CURRENCY_FMT;
  pmTot.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
  pmTot.getCell(4).numFmt = PCT_FMT;
  pmTot.getCell(4).alignment = { horizontal: "right", vertical: "middle" };

  r += 1;

  // 1D. Order Channel (POS vs QR) & Order Type Split
  r = addSectionTitle(wsSum, r, 6, "4. Order Channel (POS vs QR) & Service Type Breakdown");
  const chHead = wsSum.getRow(r++);
  chHead.values = ["Order Channel", "Bills", "Total Value (₹)", "Order Type", "Bills", "Total Value (₹)"];
  styleTableHeaderRow(chHead);

  const maxRowsCh = Math.max(data.source_breakdown.length, data.order_type_breakdown.length);
  for (let i = 0; i < maxRowsCh; i++) {
    const src = data.source_breakdown[i];
    const ot = data.order_type_breakdown[i];
    const row = wsSum.getRow(r++);
    row.values = [
      src ? src.source : "",
      src ? src.bills : "",
      src ? src.amount : "",
      ot ? ot.order_type : "",
      ot ? ot.bills : "",
      ot ? ot.amount : "",
    ];
    styleDataRow(row, i % 2 === 1);
    if (src) {
      row.getCell(2).numFmt = INT_FMT;
      row.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(3).numFmt = CURRENCY_FMT;
      row.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
    }
    if (ot) {
      row.getCell(5).numFmt = INT_FMT;
      row.getCell(5).alignment = { horizontal: "center", vertical: "middle" };
      row.getCell(6).numFmt = CURRENCY_FMT;
      row.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
    }
  }

  r += 1;
  addFooterStamp(wsSum, r, 6, footerStamp);
  autoFitColumns(wsSum, 16, 36);
  configurePrintLandscape(wsSum, 4);

  // ─── SHEET 2: BILL-WISE LEDGER (Every Single Bill + Live =SUM Totals) ───
  const wsBills = wb.addWorksheet("Bill-Wise Ledger", {
    views: [{ state: "frozen", ySplit: 5, showGridLines: true }],
  });
  const billCols = [
    "S.No", "Date", "Time", "Bill No", "Token", "Source", "Order Type", "Table",
    "Customer", "Phone", "Cashier", "Qty", "Subtotal (₹)", "Discount (₹)",
    "Discount Reason", "CGST (₹)", "SGST (₹)", "Packaging (₹)", "Grand Total (₹)",
    "Status", "Mode", "Ref / UTR", "Prints",
  ];
  let br = addTitleBanner(
    wsBills,
    billCols.length,
    restTitle,
    `BILL-WISE SALES LEDGER (${data.bills.length} BILLS)`,
    metaLine
  );
  const bHead = wsBills.getRow(br);
  bHead.values = billCols;
  styleTableHeaderRow(bHead);
  wsBills.autoFilter = {
    from: { row: br, column: 1 },
    to: { row: br, column: billCols.length },
  };
  br++;

  const bStart = br;
  data.bills.forEach((b, idx) => {
    const row = wsBills.getRow(br++);
    row.values = [
      b.sno,
      b.date,
      b.time,
      safeText(b.bill_no),
      safeText(b.token),
      b.source,
      b.order_type,
      safeText(b.table),
      safeText(b.customer_name),
      safeText(b.customer_phone),
      safeText(b.cashier_name),
      b.total_qty,
      b.subtotal,
      b.discount,
      safeText(b.discount_reason),
      b.cgst,
      b.sgst,
      b.packaging,
      b.grand_total,
      b.payment_status,
      safeText(b.payment_method),
      safeText(b.payment_ref),
      b.print_count,
    ];
    styleDataRow(row, idx % 2 === 1);

    [1, 2, 3, 6, 7, 12, 20, 23].forEach((ci) => {
      row.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    [13, 14, 16, 17, 18, 19].forEach((ci) => {
      row.getCell(ci).numFmt = CURRENCY_FMT;
      row.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
    row.getCell(19).font = { name: "Calibri", size: 10, bold: true, color: { argb: DARK_TEXT } };

    // Color-coded Payment Status badge
    const stCell = row.getCell(20);
    if (b.payment_status === "Paid") {
      stCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "DCFCE7" } };
      stCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "166534" } };
    } else if (b.payment_status === "Unpaid") {
      stCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FEF3C7" } };
      stCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "92400E" } };
    } else {
      stCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FEE2E2" } };
      stCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "991B1B" } };
    }

    // Highlight reprints (> 1) for anti-theft visibility
    if (b.print_count > 1) {
      const pCell = row.getCell(23);
      pCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FEF3C7" } };
      pCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "B45309" } };
    }
  });

  const bEnd = br - 1;
  if (data.bills.length > 0) {
    const bTot = wsBills.getRow(br++);
    bTot.values = [
      "", "", "", "TOTAL", "", "", "", "", "", "", "",
      { formula: `SUM(L${bStart}:L${bEnd})` },
      { formula: `SUM(M${bStart}:M${bEnd})` },
      { formula: `SUM(N${bStart}:N${bEnd})` },
      "",
      { formula: `SUM(P${bStart}:P${bEnd})` },
      { formula: `SUM(Q${bStart}:Q${bEnd})` },
      { formula: `SUM(R${bStart}:R${bEnd})` },
      { formula: `SUM(S${bStart}:S${bEnd})` },
      "", "", "", "",
    ];
    styleTotalRow(bTot);
    bTot.getCell(12).numFmt = INT_FMT;
    bTot.getCell(12).alignment = { horizontal: "center", vertical: "middle" };
    [13, 14, 16, 17, 18, 19].forEach((ci) => {
      bTot.getCell(ci).numFmt = CURRENCY_FMT;
      bTot.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
  }

  br += 1;
  addFooterStamp(wsBills, br, billCols.length, footerStamp);
  autoFitColumns(wsBills, 8, 28);
  configurePrintLandscape(wsBills, 5);

  // ─── SHEET 3: ITEM-WISE SALES (Top Sellers Ranking + Itemized Register) ───
  const wsItems = wb.addWorksheet("Item-Wise Sales", { views: [{ showGridLines: true }] });
  let ir = addTitleBanner(
    wsItems,
    12,
    restTitle,
    "ITEM-WISE SALES PERFORMANCE & BILL ITEM REGISTER",
    metaLine
  );

  // 3A. Consolidated Top-Selling Items Ranking
  ir = addSectionTitle(wsItems, ir, 12, "1. Top-Selling Items Summary (Sorted by Revenue)");
  const ipHead = wsItems.getRow(ir++);
  ipHead.values = [
    "Rank", "Item Code", "Item Name", "Category", "Total Qty", "Avg Rate (₹)", "Gross Sales (₹)", "% Share",
    "", "", "", "",
  ];
  styleTableHeaderRow(ipHead);

  const ipStart = ir;
  data.items_summary.forEach((it, idx) => {
    const row = wsItems.getRow(ir++);
    row.values = [
      idx + 1,
      safeText(it.item_code),
      safeText(it.item_name),
      safeText(it.category),
      it.total_qty,
      it.avg_rate,
      it.gross_sales,
      it.share_pct,
    ];
    styleDataRow(row, idx % 2 === 1);
    row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
    row.getCell(5).numFmt = INT_FMT;
    row.getCell(5).alignment = { horizontal: "center", vertical: "middle" };
    row.getCell(6).numFmt = CURRENCY_FMT;
    row.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
    row.getCell(7).numFmt = CURRENCY_FMT;
    row.getCell(7).alignment = { horizontal: "right", vertical: "middle" };
    row.getCell(8).numFmt = PCT_FMT;
    row.getCell(8).alignment = { horizontal: "right", vertical: "middle" };
  });
  const ipEnd = ir - 1;
  if (data.items_summary.length > 0) {
    const ipTot = wsItems.getRow(ir++);
    ipTot.values = [
      "", "", "TOTAL ITEMS SUMMARY", "",
      { formula: `SUM(E${ipStart}:E${ipEnd})` },
      "",
      { formula: `SUM(G${ipStart}:G${ipEnd})` },
      100,
    ];
    styleTotalRow(ipTot);
    ipTot.getCell(5).numFmt = INT_FMT;
    ipTot.getCell(5).alignment = { horizontal: "center", vertical: "middle" };
    ipTot.getCell(7).numFmt = CURRENCY_FMT;
    ipTot.getCell(7).alignment = { horizontal: "right", vertical: "middle" };
    ipTot.getCell(8).numFmt = PCT_FMT;
    ipTot.getCell(8).alignment = { horizontal: "right", vertical: "middle" };
  }

  ir += 1;

  // 3B. Bill-by-Bill Itemized Register
  ir = addSectionTitle(wsItems, ir, 12, `2. Complete Bill-by-Bill Item Register (${data.items_register.length} Lines)`);
  const irHead = wsItems.getRow(ir++);
  irHead.values = [
    "Date", "Time", "Bill No", "Token / Table", "Order Type", "Item Code",
    "Item Name", "Category", "Qty", "Unit Rate (₹)", "Line Total (₹)", "Notes",
  ];
  styleTableHeaderRow(irHead);

  const regStart = ir;
  data.items_register.forEach((line, idx) => {
    const row = wsItems.getRow(ir++);
    row.values = [
      line.date,
      line.time,
      safeText(line.bill_no),
      safeText(line.token_or_table),
      line.order_type,
      safeText(line.item_code),
      safeText(line.item_name),
      safeText(line.category),
      line.quantity,
      line.unit_price,
      line.line_total,
      safeText(line.item_notes),
    ];
    styleDataRow(row, idx % 2 === 1);
    [1, 2, 5, 9].forEach((ci) => {
      row.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    row.getCell(9).numFmt = INT_FMT;
    [10, 11].forEach((ci) => {
      row.getCell(ci).numFmt = CURRENCY_FMT;
      row.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
  });
  const regEnd = ir - 1;
  if (data.items_register.length > 0) {
    const regTot = wsItems.getRow(ir++);
    regTot.values = [
      "", "", "TOTAL SOLD LINES", "", "", "", "", "",
      { formula: `SUM(I${regStart}:I${regEnd})` },
      "",
      { formula: `SUM(K${regStart}:K${regEnd})` },
      "",
    ];
    styleTotalRow(regTot);
    regTot.getCell(9).numFmt = INT_FMT;
    regTot.getCell(9).alignment = { horizontal: "center", vertical: "middle" };
    regTot.getCell(11).numFmt = CURRENCY_FMT;
    regTot.getCell(11).alignment = { horizontal: "right", vertical: "middle" };
  }

  ir += 1;
  addFooterStamp(wsItems, ir, 12, footerStamp);
  autoFitColumns(wsItems, 10, 30);
  configurePrintLandscape(wsItems, 4);

  // ─── SHEET 4: DAY-WISE & TIME-WISE (HOURLY) BREAKDOWN ────────────────────
  const wsTime = wb.addWorksheet("Day & Time-Wise", { views: [{ showGridLines: true }] });
  let tr = addTitleBanner(
    wsTime,
    9,
    restTitle,
    "DAY-WISE SALES TREND & HOURLY PEAK-TIME BREAKDOWN",
    metaLine
  );

  // 4A. Per-Day Summary
  tr = addSectionTitle(wsTime, tr, 9, "1. Date-Wise Daily Summary");
  const dHead = wsTime.getRow(tr++);
  dHead.values = [
    "Date", "Total Bills", "Paid Bills", "Cash (₹)", "UPI (₹)", "Card (₹)",
    "Discount (₹)", "GST (₹)", "Paid Revenue (₹)",
  ];
  styleTableHeaderRow(dHead);

  const dStart = tr;
  data.daily_breakdown.forEach((d, idx) => {
    const row = wsTime.getRow(tr++);
    row.values = [d.date, d.bills, d.paid_bills, d.cash, d.upi, d.card, d.discount, d.gst, d.total_revenue];
    styleDataRow(row, idx % 2 === 1);
    [1, 2, 3].forEach((ci) => {
      row.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    [2, 3].forEach((ci) => (row.getCell(ci).numFmt = INT_FMT));
    [4, 5, 6, 7, 8, 9].forEach((ci) => {
      row.getCell(ci).numFmt = CURRENCY_FMT;
      row.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
    row.getCell(9).font = { name: "Calibri", size: 10, bold: true, color: { argb: DARK_TEXT } };
  });
  const dEnd = tr - 1;
  if (data.daily_breakdown.length > 0) {
    const dTot = wsTime.getRow(tr++);
    dTot.values = [
      "TOTAL",
      { formula: `SUM(B${dStart}:B${dEnd})` },
      { formula: `SUM(C${dStart}:C${dEnd})` },
      { formula: `SUM(D${dStart}:D${dEnd})` },
      { formula: `SUM(E${dStart}:E${dEnd})` },
      { formula: `SUM(F${dStart}:F${dEnd})` },
      { formula: `SUM(G${dStart}:G${dEnd})` },
      { formula: `SUM(H${dStart}:H${dEnd})` },
      { formula: `SUM(I${dStart}:I${dEnd})` },
    ];
    styleTotalRow(dTot);
    [2, 3].forEach((ci) => {
      dTot.getCell(ci).numFmt = INT_FMT;
      dTot.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    [4, 5, 6, 7, 8, 9].forEach((ci) => {
      dTot.getCell(ci).numFmt = CURRENCY_FMT;
      dTot.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
  }

  tr += 1;

  // 4B. Hourly / Time-Wise Breakdown
  tr = addSectionTitle(wsTime, tr, 9, "2. Time-Wise / Hourly Sales Breakdown (IST)");
  const hHead = wsTime.getRow(tr++);
  hHead.values = ["Time Slot (IST)", "Bills", "Items Qty", "Total Sales (₹)", "Avg Bill (₹)", "", "", "", ""];
  styleTableHeaderRow(hHead);

  const hStart = tr;
  const peakRev = Math.max(0, ...data.hourly_breakdown.map((h) => h.revenue));
  data.hourly_breakdown.forEach((h, idx) => {
    const row = wsTime.getRow(tr++);
    const avg = h.bills > 0 ? Math.round((h.revenue / h.bills) * 100) / 100 : 0;
    row.values = [
      h.hour_slot,
      h.bills,
      h.items_qty,
      h.revenue,
      avg,
      h.revenue === peakRev && peakRev > 0 ? "★ PEAK HOUR" : "",
    ];
    styleDataRow(row, idx % 2 === 1);
    [1, 2, 3].forEach((ci) => {
      row.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    [2, 3].forEach((ci) => (row.getCell(ci).numFmt = INT_FMT));
    [4, 5].forEach((ci) => {
      row.getCell(ci).numFmt = CURRENCY_FMT;
      row.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
    if (h.revenue === peakRev && peakRev > 0) {
      row.getCell(6).font = { name: "Calibri", size: 10, bold: true, color: { argb: "166534" } };
      row.getCell(6).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "DCFCE7" } };
      row.getCell(6).alignment = { horizontal: "center", vertical: "middle" };
    }
  });
  const hEnd = tr - 1;
  if (data.hourly_breakdown.length > 0) {
    const hTot = wsTime.getRow(tr++);
    hTot.values = [
      "TOTAL",
      { formula: `SUM(B${hStart}:B${hEnd})` },
      { formula: `SUM(C${hStart}:C${hEnd})` },
      { formula: `SUM(D${hStart}:D${hEnd})` },
      "",
    ];
    styleTotalRow(hTot);
    [2, 3].forEach((ci) => {
      hTot.getCell(ci).numFmt = INT_FMT;
      hTot.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    hTot.getCell(4).numFmt = CURRENCY_FMT;
    hTot.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
  }

  tr += 1;
  addFooterStamp(wsTime, tr, 9, footerStamp);
  autoFitColumns(wsTime, 12, 26);
  configurePrintLandscape(wsTime, 4);

  // ─── SHEET 5: STAFF SHIFT COLLECTION & SECURITY AUDIT (Cashier Tally + Admin Audit) ───
  const wsStaff = wb.addWorksheet(data.meta.include_audit ? "Staff & Audit" : "Cashier Collection", {
    views: [{ showGridLines: true }],
  });
  let sr = addTitleBanner(
    wsStaff,
    8,
    restTitle,
    data.meta.include_audit
      ? "CASHIER SHIFT COLLECTION & ANTI-THEFT AUDIT LOG"
      : "CASHIER SHIFT COLLECTION SUMMARY",
    metaLine
  );

  sr = addSectionTitle(wsStaff, sr, 8, "1. Cashier-Wise Collection Summary (Shift Handover Tally)");
  const cHead = wsStaff.getRow(sr++);
  cHead.values = [
    "Cashier / Staff", "Bills", "Cash (₹)", "UPI (₹)", "Card (₹)",
    "Total Collected (₹)", "Discounts Given (₹)", "Reprints",
  ];
  styleTableHeaderRow(cHead);

  const cStart = sr;
  data.cashier_collection.forEach((c, idx) => {
    const row = wsStaff.getRow(sr++);
    row.values = [
      safeText(c.cashier_name),
      c.bills,
      c.cash,
      c.upi,
      c.card,
      c.total_collected,
      c.discounts_given,
      c.reprints,
    ];
    styleDataRow(row, idx % 2 === 1);
    [2, 8].forEach((ci) => {
      row.getCell(ci).numFmt = INT_FMT;
      row.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    [3, 4, 5, 6, 7].forEach((ci) => {
      row.getCell(ci).numFmt = CURRENCY_FMT;
      row.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
    row.getCell(6).font = { name: "Calibri", size: 10, bold: true, color: { argb: DARK_TEXT } };
  });
  const cEnd = sr - 1;
  if (data.cashier_collection.length > 0) {
    const cTot = wsStaff.getRow(sr++);
    cTot.values = [
      "TOTAL COLLECTION",
      { formula: `SUM(B${cStart}:B${cEnd})` },
      { formula: `SUM(C${cStart}:C${cEnd})` },
      { formula: `SUM(D${cStart}:D${cEnd})` },
      { formula: `SUM(E${cStart}:E${cEnd})` },
      { formula: `SUM(F${cStart}:F${cEnd})` },
      { formula: `SUM(G${cStart}:G${cEnd})` },
      { formula: `SUM(H${cStart}:H${cEnd})` },
    ];
    styleTotalRow(cTot);
    [2, 8].forEach((ci) => {
      cTot.getCell(ci).numFmt = INT_FMT;
      cTot.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
    });
    [3, 4, 5, 6, 7].forEach((ci) => {
      cTot.getCell(ci).numFmt = CURRENCY_FMT;
      cTot.getCell(ci).alignment = { horizontal: "right", vertical: "middle" };
    });
  }

  if (data.meta.include_audit) {
    sr += 1;
    sr = addSectionTitle(
      wsStaff,
      sr,
      8,
      `2. Security & Exception Audit Trail (${data.audit_events.length} Events — Discounts, Reprints, Refunds, Shifts)`
    );
    const aHead = wsStaff.getRow(sr++);
    aHead.values = ["Date & Time (IST)", "Event Type", "Bill No", "Performed By", "Details", "", "", ""];
    styleTableHeaderRow(aHead);
    wsStaff.mergeCells(`E${sr - 1}:H${sr - 1}`);

    if (data.audit_events.length === 0) {
      const emptyA = wsStaff.getRow(sr++);
      emptyA.values = ["No discount, reprint, refund or shift exceptions recorded in this period."];
      wsStaff.mergeCells(`A${sr - 1}:H${sr - 1}`);
      styleDataRow(emptyA, false);
    } else {
      data.audit_events.forEach((ae, idx) => {
        const row = wsStaff.getRow(sr++);
        row.values = [
          ae.date_time,
          ae.event_type,
          safeText(ae.bill_no),
          safeText(ae.performed_by),
          safeText(ae.details),
        ];
        wsStaff.mergeCells(`E${sr - 1}:H${sr - 1}`);
        styleDataRow(row, idx % 2 === 1);
      });
    }
  }

  sr += 1;
  addFooterStamp(wsStaff, sr, 8, footerStamp);
  autoFitColumns(wsStaff, 12, 34);
  configurePrintLandscape(wsStaff, 4);

  const buf = await wb.xlsx.writeBuffer();
  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeRest = slugFilename(rest.name || "Restaurant");
  triggerXlsxDownload(buf, `${safeRest}_${slugFilename(filenamePrefix)}_${dateStamp}.xlsx`);
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. REUSABLE STYLED SINGLE-SHEET EXCEL EXPORTER (Reports Tabs / Sessions / Audit)
// ═════════════════════════════════════════════════════════════════════════════

export interface SimpleExcelColumn {
  header: string;
  type?: "text" | "number" | "currency" | "percent" | "center";
  sum?: boolean;
}

export async function exportTableToExcel(options: {
  filename: string;
  sheetName: string;
  restaurantName?: string;
  title: string;
  subtitle: string;
  columns: SimpleExcelColumn[];
  rows: Array<Array<string | number | null | undefined>>;
}): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const ws = wb.addWorksheet(options.sheetName.slice(0, 31), {
    views: [{ state: "frozen", ySplit: 5, showGridLines: true }],
  });

  const colCount = Math.max(1, options.columns.length);
  const istNow = new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  let r = addTitleBanner(
    ws,
    colCount,
    options.restaurantName || "Restaurant Management System",
    options.title.toUpperCase(),
    `${options.subtitle}   •   Exported on ${istNow}`
  );

  const hRow = ws.getRow(r);
  hRow.values = options.columns.map((c) => c.header);
  styleTableHeaderRow(hRow);
  ws.autoFilter = {
    from: { row: r, column: 1 },
    to: { row: r, column: colCount },
  };
  r++;

  const startRow = r;
  options.rows.forEach((rawRow, idx) => {
    const row = ws.getRow(r++);
    row.values = options.columns.map((col, ci) => {
      const v = rawRow[ci];
      if (col.type === "currency" || col.type === "number" || col.type === "percent") {
        return safeNum(v);
      }
      return safeText(v);
    });
    styleDataRow(row, idx % 2 === 1);

    options.columns.forEach((col, ci) => {
      const cell = row.getCell(ci + 1);
      if (col.type === "currency") {
        cell.numFmt = CURRENCY_FMT;
        cell.alignment = { horizontal: "right", vertical: "middle" };
      } else if (col.type === "number") {
        cell.numFmt = INT_FMT;
        cell.alignment = { horizontal: "center", vertical: "middle" };
      } else if (col.type === "percent") {
        cell.numFmt = PCT_FMT;
        cell.alignment = { horizontal: "right", vertical: "middle" };
      } else if (col.type === "center") {
        cell.alignment = { horizontal: "center", vertical: "middle" };
      }
    });
  });

  const endRow = r - 1;
  const hasAnySum = options.columns.some((c) => c.sum);
  if (hasAnySum && options.rows.length > 0) {
    const totRow = ws.getRow(r++);
    totRow.values = options.columns.map((col, ci) => {
      if (ci === 0) return "TOTAL";
      if (col.sum) {
        const colLetter = ws.getColumn(ci + 1).letter;
        return { formula: `SUM(${colLetter}${startRow}:${colLetter}${endRow})` };
      }
      return "";
    });
    styleTotalRow(totRow);
    options.columns.forEach((col, ci) => {
      if (!col.sum) return;
      const cell = totRow.getCell(ci + 1);
      if (col.type === "currency") {
        cell.numFmt = CURRENCY_FMT;
        cell.alignment = { horizontal: "right", vertical: "middle" };
      } else if (col.type === "number") {
        cell.numFmt = INT_FMT;
        cell.alignment = { horizontal: "center", vertical: "middle" };
      }
    });
  }

  r += 1;
  addFooterStamp(ws, r, colCount, `Generated from RestaurantMS Live Database  |  ${istNow}`);
  autoFitColumns(ws, 10, 38);
  configurePrintLandscape(ws, 5);

  const buf = await wb.xlsx.writeBuffer();
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerXlsxDownload(buf, `${slugFilename(options.filename)}_${dateStamp}.xlsx`);
}
