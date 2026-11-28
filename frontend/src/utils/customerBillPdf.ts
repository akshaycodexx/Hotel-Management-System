import { jsPDF } from "jspdf";

export interface CustomerBillPdfItem {
  item_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  item_notes?: string | null;
}

export interface CustomerBillPdfData {
  restaurantName: string;
  restaurantAddress?: string;
  restaurantPhone?: string;
  restaurantGST?: string;
  invoiceNo: string;
  tableName?: string;
  orderType?: string;
  tokenNumber?: string | null;
  customerName?: string;
  customerPhone?: string;
  dateStr: string;
  timeStr: string;
  items: CustomerBillPdfItem[];
  subtotal: number;
  discount: number;
  packagingCharge?: number;
  cgst: number;
  sgst: number;
  taxTotal: number;
  effectiveTaxRate?: number;
  grandTotal: number;
  paymentMethod: string;
  paymentStatus: string;
  paymentRef?: string | null;
  busyRef?: string | null;
}

function formatGstHalfLabel(data: CustomerBillPdfData): { cgstLabel: string; sgstLabel: string } {
  let rate = Number(data.effectiveTaxRate ?? 0);
  if (rate <= 0) {
    const taxable = Math.max(0, Number(data.subtotal || 0) - Number(data.discount || 0));
    if (taxable > 0 && Number(data.taxTotal || 0) > 0) {
      rate = Math.round((Number(data.taxTotal) / taxable) * 1000) / 10;
    }
  }
  if (rate > 0 && Number.isFinite(rate)) {
    const half = Math.round((rate / 2) * 100) / 100;
    return {
      cgstLabel: `CGST (${half}%)`,
      sgstLabel: `SGST (${half}%)`,
    };
  }
  return { cgstLabel: "CGST", sgstLabel: "SGST" };
}

function moneyAscii(val: unknown): string {
  const n = Number(val ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  return `Rs. ${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function moneyRupeeHtml(val: unknown): string {
  const n = Number(val ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeFilePart(s: string): string {
  return s
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48);
}

/**
 * Generates & directly downloads a crisp, vector-sharp, professional A4 Tax Invoice PDF.
 * Works on iOS Safari, Android Chrome, and Desktop Edge/Chrome — NEVER popup-blocked!
 */
export function downloadCustomerBillPdf(data: CustomerBillPdfData): string {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth(); // 210mm
  const pageH = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 16;
  const contentW = pageW - margin * 2; // 178mm

  const isPaid = data.paymentStatus.toLowerCase() === "completed" || data.paymentStatus.toLowerCase() === "paid";
  const cleanPhone =
    data.customerPhone && data.customerPhone !== "0000000000" ? data.customerPhone : "";

  // ─── 1. EXECUTIVE DARK-NAVY BRANDED HEADER BANNER ───────────────────────
  doc.setFillColor(15, 23, 42); // #0F172A
  doc.rect(0, 0, pageW, 42, "F");

  // Accent bar underneath
  doc.setFillColor(37, 99, 235); // #2563EB Royal Blue
  doc.rect(0, 42, pageW, 2, "F");

  // Restaurant Name
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text((data.restaurantName || "RESTAURANT").toUpperCase(), margin, 16);

  // Restaurant Contact / Address / GSTIN
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225); // #CBD5E1
  let headerY = 23;
  if (data.restaurantAddress) {
    const addrLines = doc.splitTextToSize(data.restaurantAddress, 118);
    doc.text(addrLines.slice(0, 2), margin, headerY);
    headerY += addrLines.slice(0, 2).length * 4.5;
  }
  const contactBits = [
    data.restaurantPhone ? `Phone: ${data.restaurantPhone}` : "",
    data.restaurantGST ? `GSTIN: ${data.restaurantGST}` : "",
  ].filter(Boolean);
  if (contactBits.length > 0) {
    doc.text(contactBits.join("   |   "), margin, Math.min(headerY + 1, 36));
  }

  // Right-side "TAX INVOICE" label + PAID/PENDING badge
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(isPaid ? "TAX INVOICE" : "PROFORMA BILL", pageW - margin, 17, { align: "right" });

  // Status pill
  const badgeText = isPaid ? "PAID" : data.paymentStatus.toUpperCase();
  const badgeW = 26;
  const badgeH = 7;
  const badgeX = pageW - margin - badgeW;
  const badgeY = 22;
  if (isPaid) {
    doc.setFillColor(16, 185, 129); // #10B981 Emerald
  } else {
    doc.setFillColor(245, 158, 11); // #F59E0B Amber
  }
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2, 2, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(badgeText, badgeX + badgeW / 2, badgeY + 4.9, { align: "center" });

  // ─── 2. INVOICE & GUEST METADATA CARD ───────────────────────────────────
  let y = 52;
  doc.setFillColor(248, 250, 252); // #F8FAFC
  doc.setDrawColor(226, 232, 240); // #E2E8F0
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentW, 28, 2.5, 2.5, "FD");

  const colLeftX = margin + 5;
  const colLeftValX = margin + 32;
  const colRightX = margin + contentW / 2 + 5;
  const colRightValX = margin + contentW / 2 + 34;

  const drawMetaRow = (
    rowY: number,
    lLabel: string,
    lVal: string,
    rLabel: string,
    rVal: string
  ) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139); // #64748B
    doc.text(lLabel, colLeftX, rowY);
    doc.text(rLabel, colRightX, rowY);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42); // #0F172A
    doc.text(lVal, colLeftValX, rowY, { maxWidth: 56 });
    doc.text(rVal, colRightValX, rowY, { maxWidth: 53 });
  };

  const tableDisplay = [
    data.tableName || "Counter / Walk-in",
    data.tokenNumber ? `Token ${data.tokenNumber}` : "",
    !data.tokenNumber && data.orderType ? data.orderType : "",
  ]
    .filter(Boolean)
    .join(" | ");

  drawMetaRow(y + 7, "Invoice No:", data.invoiceNo, "Date:", data.dateStr);
  drawMetaRow(
    y + 14.5,
    "Customer:",
    `${data.customerName || "Guest"}${cleanPhone ? ` (${cleanPhone})` : ""}`,
    "Time:",
    data.timeStr
  );
  drawMetaRow(
    y + 22,
    "Table / Type:",
    tableDisplay,
    "Payment Mode:",
    `${data.paymentMethod.toUpperCase()}${data.paymentRef ? ` | ${data.paymentRef.slice(0, 14)}` : ""}`
  );

  // ─── 3. ITEMIZED ORDER TABLE ────────────────────────────────────────────
  y += 36;

  const colSno = margin + 3;
  const colItem = margin + 14;
  const colQty = margin + 108;
  const colRate = margin + 138;
  const colAmt = margin + contentW - 4;

  const drawTableHeader = (headerTopY: number) => {
    doc.setFillColor(30, 58, 138); // #1E3A8A Navy
    doc.roundedRect(margin, headerTopY, contentW, 9, 1.5, 1.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("#", colSno, headerTopY + 6);
    doc.text("ITEM DESCRIPTION", colItem, headerTopY + 6);
    doc.text("QTY", colQty, headerTopY + 6, { align: "center" });
    doc.text("RATE", colRate, headerTopY + 6, { align: "right" });
    doc.text("AMOUNT", colAmt, headerTopY + 6, { align: "right" });
    return headerTopY + 9;
  };

  y = drawTableHeader(y);

  const items = data.items || [];
  let totalQty = 0;

  if (items.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text("No line items recorded.", pageW / 2, y + 8, { align: "center" });
    y += 14;
  } else {
    items.forEach((it, idx) => {
      totalQty += Number(it.quantity || 0);
      const nameLines = doc.splitTextToSize(String(it.item_name || "Item"), 86);
      const noteLines = it.item_notes
        ? doc.splitTextToSize(`Note: ${it.item_notes}`, 84)
        : [];
      const rowH = Math.max(8.5, nameLines.length * 4.5 + noteLines.length * 3.8 + 3.5);

      // Page break guard
      if (y + rowH > pageH - 60) {
        doc.addPage();
        y = drawTableHeader(16);
      }

      // Alternating zebra shading
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, rowH, "F");
      }

      // Subtle bottom row border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, y + rowH, margin + contentW, y + rowH);

      const textY = y + 5.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`${idx + 1}.`, colSno, textY);

      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(nameLines, colItem, textY);

      if (noteLines.length > 0) {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(noteLines, colItem, textY + nameLines.length * 4.5);
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(String(it.quantity), colQty, textY, { align: "center" });

      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(moneyAscii(it.unit_price), colRate, textY, { align: "right" });

      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(moneyAscii(it.line_total || it.unit_price * it.quantity), colAmt, textY, {
        align: "right",
      });

      y += rowH;
    });
  }

  // ─── 4. TOTALS & GST BREAKDOWN BOX ──────────────────────────────────────
  if (y + 56 > pageH - 22) {
    doc.addPage();
    y = 20;
  }

  y += 6;
  const summaryW = 86;
  const summaryX = pageW - margin - summaryW;

  // Left-side order summary note
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("Order Summary", margin, y + 5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Total Items: ${items.length} line(s)  |  Total Qty: ${totalQty}`, margin, y + 11);
  doc.text(`Payment Status: ${isPaid ? "Paid & Verified" : data.paymentStatus}`, margin, y + 16.5);
  if (data.paymentRef) {
    doc.text(`Transaction Ref: ${data.paymentRef}`, margin, y + 22);
  }
  if (data.busyRef) {
    doc.text(`Voucher Ref: ${data.busyRef}`, margin, y + 27.5);
  }

  // Right-side totals table
  const drawSumRow = (rowY: number, label: string, val: string, colorRgb?: [number, number, number]) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    if (colorRgb) {
      doc.setTextColor(colorRgb[0], colorRgb[1], colorRgb[2]);
    } else {
      doc.setTextColor(71, 85, 105);
    }
    doc.text(label, summaryX + 3, rowY);

    doc.setFont("helvetica", "bold");
    if (colorRgb) {
      doc.setTextColor(colorRgb[0], colorRgb[1], colorRgb[2]);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(val, pageW - margin - 3, rowY, { align: "right" });
  };

  const { cgstLabel, sgstLabel } = formatGstHalfLabel(data);
  const packaging = Number(data.packagingCharge ?? 0);

  let sy = y + 5;
  drawSumRow(sy, "Subtotal", moneyAscii(data.subtotal));
  sy += 6.5;

  if (data.discount > 0) {
    drawSumRow(sy, "Discount", `- ${moneyAscii(data.discount)}`, [4, 120, 87]);
    sy += 6.5;
  }

  if (packaging > 0) {
    drawSumRow(sy, "Packaging Charges", moneyAscii(packaging));
    sy += 6.5;
  }

  if (data.taxTotal > 0 || data.cgst > 0 || data.sgst > 0) {
    drawSumRow(sy, cgstLabel, moneyAscii(data.cgst));
    sy += 6;
    drawSumRow(sy, sgstLabel, moneyAscii(data.sgst));
    sy += 7;
  }

  // Highlighted Grand Total bar
  doc.setFillColor(15, 23, 42); // #0F172A
  doc.roundedRect(summaryX, sy - 4.5, summaryW, 11.5, 2, 2, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("GRAND TOTAL", summaryX + 4, sy + 2.8);
  doc.setFontSize(12);
  doc.text(moneyAscii(data.grandTotal), pageW - margin - 4, sy + 2.8, { align: "right" });

  // ─── 5. OFFICIAL FOOTER ─────────────────────────────────────────────────
  const footerY = Math.max(sy + 24, pageH - 26);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, footerY - 5, pageW - margin, footerY - 5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Thank you for dining with us! Please visit again.", pageW / 2, footerY + 1, {
    align: "center",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `This is a computer-generated ${isPaid ? "Tax Invoice" : "Bill"} from ${data.restaurantName || "Restaurant"}`,
    pageW / 2,
    footerY + 6.5,
    { align: "center" }
  );

  const fileName = `${sanitizeFilePart(data.restaurantName || "Restaurant")}_Bill_${sanitizeFilePart(data.invoiceNo)}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * Popup-Free Hidden-Iframe Print for Customer Receipt (self-contained professional CSS — ZERO Tailwind dependency!)
 */
export function printCustomerBillHtml(data: CustomerBillPdfData): void {
  const isPaid =
    data.paymentStatus.toLowerCase() === "completed" ||
    data.paymentStatus.toLowerCase() === "paid";
  const cleanPhone =
    data.customerPhone && data.customerPhone !== "0000000000" ? data.customerPhone : "";
  const totalQty = data.items.reduce((s, it) => s + Number(it.quantity || 0), 0);

  const rowsHtml = data.items
    .map(
      (it, idx) => `
      <tr>
        <td style="width:18px;color:#64748b;">${idx + 1}.</td>
        <td>
          <div style="font-weight:700;color:#0f172a;">${escHtml(it.item_name)}</div>
          ${it.item_notes ? `<div style="font-size:10px;font-style:italic;color:#64748b;">Note: ${escHtml(it.item_notes)}</div>` : ""}
        </td>
        <td style="text-align:center;font-family:monospace;font-weight:700;">${escHtml(it.quantity)}</td>
        <td style="text-align:right;font-family:monospace;color:#475569;">${moneyRupeeHtml(it.unit_price)}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700;color:#0f172a;">${moneyRupeeHtml(it.line_total || it.unit_price * it.quantity)}</td>
      </tr>`
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice - ${escHtml(data.invoiceNo)}</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      width: 74mm;
      margin: 0 auto;
      padding: 8px 6px;
      color: #0f172a;
      font-size: 11.5px;
      line-height: 1.4;
      background: #fff;
    }
    .center { text-align: center; }
    .title { font-size: 16px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; }
    .sub { font-size: 10.5px; color: #334155; margin-top: 2px; }
    .badge {
      display: inline-block;
      border: 1.5px solid #0f172a;
      border-radius: 4px;
      padding: 2px 10px;
      font-weight: 800;
      font-size: 11px;
      margin: 6px 0 4px;
      letter-spacing: 0.8px;
    }
    .hr { border-top: 1px dashed #64748b; margin: 7px 0; }
    .hr-solid { border-top: 1.5px solid #0f172a; margin: 7px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; margin: 2px 0; font-size: 11px; }
    .muted { color: #475569; }
    .bold { font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 2px; }
    th, td { padding: 3.5px 0; vertical-align: top; }
    th { border-top: 1px solid #0f172a; border-bottom: 1px solid #0f172a; font-size: 10px; text-transform: uppercase; text-align: left; }
    td { font-size: 11px; border-bottom: 1px dotted #cbd5e1; }
    tr:last-child td { border-bottom: none; }
    .total { font-size: 14.5px; font-weight: 800; padding: 4px 0; }
    .pay-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px; margin-top: 5px; }
    .footer { text-align: center; margin-top: 10px; font-size: 10.5px; color: #334155; }
  </style>
</head>
<body>
  <div class="center">
    <div class="title">${escHtml(data.restaurantName || "Restaurant")}</div>
    ${data.restaurantAddress ? `<div class="sub">${escHtml(data.restaurantAddress)}</div>` : ""}
    ${data.restaurantPhone ? `<div class="sub">Phone: ${escHtml(data.restaurantPhone)}</div>` : ""}
    ${data.restaurantGST ? `<div class="sub bold">GSTIN: ${escHtml(data.restaurantGST)}</div>` : ""}
    <div class="badge">${isPaid ? "TAX INVOICE" : "PROFORMA BILL"}</div>
  </div>
  <div class="hr"></div>
  <div class="row"><span class="muted">Invoice No:</span><span class="bold">${escHtml(data.invoiceNo)}</span></div>
  <div class="row"><span class="muted">Date &amp; Time:</span><span class="bold">${escHtml(data.dateStr)} · ${escHtml(data.timeStr)}</span></div>
  <div class="row"><span class="muted">Table:</span><span class="bold">${escHtml(data.tableName || "Counter")}</span></div>
  <div class="row"><span class="muted">Customer:</span><span class="bold">${escHtml(data.customerName || "Guest")}${cleanPhone ? ` (${escHtml(cleanPhone)})` : ""}</span></div>
  <div class="hr"></div>
  <table>
    <thead>
      <tr>
        <th style="width:18px;">#</th>
        <th>Item</th>
        <th style="text-align:center;">Qty</th>
        <th style="text-align:right;">Rate</th>
        <th style="text-align:right;">Amt</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="hr"></div>
  <div class="row"><span class="muted">Subtotal (${totalQty} qty)</span><span class="bold">${moneyRupeeHtml(data.subtotal)}</span></div>
  ${data.discount > 0 ? `<div class="row"><span>Discount</span><span class="bold">-${moneyRupeeHtml(data.discount)}</span></div>` : ""}
  ${Number(data.packagingCharge ?? 0) > 0 ? `<div class="row"><span class="muted">Packaging Charges</span><span>${moneyRupeeHtml(data.packagingCharge)}</span></div>` : ""}
  ${data.taxTotal > 0 ? `<div class="row"><span class="muted">${escHtml(formatGstHalfLabel(data).cgstLabel)}</span><span>${moneyRupeeHtml(data.cgst)}</span></div><div class="row"><span class="muted">${escHtml(formatGstHalfLabel(data).sgstLabel)}</span><span>${moneyRupeeHtml(data.sgst)}</span></div>` : ""}
  <div class="hr-solid"></div>
  <div class="row total"><span>GRAND TOTAL</span><span>${moneyRupeeHtml(data.grandTotal)}</span></div>
  <div class="hr-solid"></div>
  <div class="pay-box">
    <div class="row"><span class="bold">Payment Status</span><span class="bold">${isPaid ? "PAID" : escHtml(data.paymentStatus.toUpperCase())}</span></div>
    <div class="row"><span class="muted">Payment Mode</span><span class="bold">${escHtml(data.paymentMethod.toUpperCase())}</span></div>
    ${data.paymentRef ? `<div class="row"><span class="muted">Ref / UTR</span><span>${escHtml(data.paymentRef)}</span></div>` : ""}
  </div>
  <div class="footer">
    <div class="bold">Thank you for dining with us!</div>
    <div>Please visit again.</div>
  </div>
</body>
</html>`;

  const existing = document.getElementById("rms-customer-print-frame");
  if (existing) existing.remove();

  const iframe = document.createElement("iframe");
  iframe.id = "rms-customer-print-frame";
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    window.print();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const printWin = iframe.contentWindow;
  setTimeout(() => {
    try {
      printWin.focus();
      printWin.print();
    } finally {
      setTimeout(() => iframe.remove(), 1500);
    }
  }, 150);
}
