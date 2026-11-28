import type { PosKotPayload, PosSessionResponse } from "../api/posApi";

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function money(n: unknown): string {
  const num = Number(n ?? 0);
  return `₹${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
}

function formatBillDateTime(raw?: string | null): string {
  const src = raw
    ? raw.endsWith("Z") || raw.includes("+") || raw.includes("-", 10)
      ? raw
      : raw + "Z"
    : null;
  const d = src ? new Date(src) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  return valid.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function openThermalPrintWindow(title: string, bodyHtml: string): void {
  const fullHtml = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: 80mm auto; margin: 3mm; }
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
    .mono { font-family: 'Courier New', Courier, monospace; }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .extrabold { font-weight: 800; }
    .title { font-size: 16px; font-weight: 800; letter-spacing: 0.3px; text-transform: uppercase; }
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
      text-transform: uppercase;
    }
    .paid-stamp {
      display: inline-block;
      border: 1.5px solid #0f172a;
      border-radius: 4px;
      padding: 2px 8px;
      font-weight: 800;
      font-size: 10.5px;
      letter-spacing: 1px;
    }
    .dup {
      border: 1.5px dashed #0f172a;
      padding: 3px 6px;
      font-weight: 800;
      font-size: 10.5px;
      margin: 6px 0;
      text-align: center;
      letter-spacing: 0.6px;
    }
    .hr { border-top: 1px dashed #64748b; margin: 7px 0; }
    .hr-solid { border-top: 1.5px solid #0f172a; margin: 7px 0; }
    .meta-grid { font-size: 10.5px; }
    .row { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin: 2px 0; }
    .muted { color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-top: 2px; }
    th, td { padding: 3.5px 0; vertical-align: top; }
    th {
      border-top: 1px solid #0f172a;
      border-bottom: 1px solid #0f172a;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      text-align: left;
    }
    td { font-size: 11px; border-bottom: 1px dotted #cbd5e1; }
    tr:last-child td { border-bottom: none; }
    .note { font-size: 9.5px; font-style: italic; color: #475569; padding-top: 1px; }
    .total-box {
      padding: 5px 0;
      font-size: 14.5px;
      font-weight: 800;
    }
    .pay-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 5px 7px;
      margin-top: 4px;
      font-size: 10.5px;
    }
    .footer {
      margin-top: 10px;
      font-size: 10.5px;
      text-align: center;
      color: #334155;
    }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;

  // Print via hidden iframe — NEVER blocked by browser popup blockers and opens direct crisp print preview!
  const existing = document.getElementById("rms-pos-print-frame");
  if (existing) existing.remove();

  const iframe = document.createElement("iframe");
  iframe.id = "rms-pos-print-frame";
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
  doc.write(fullHtml);
  doc.close();

  const printWin = iframe.contentWindow;
  setTimeout(() => {
    try {
      printWin.focus();
      printWin.print();
    } finally {
      setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  }, 150);
}

function buildKotSectionHtml(kot: PosKotPayload, restaurantName: string): string {
  const timeStr = new Date(kot.created_at || Date.now()).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  const isParcel = kot.order_type === "Takeaway";
  const isRealTable = Boolean(
    kot.table_name && !kot.table_name.toLowerCase().includes("counter / takeaway")
  );
  const headerTag = isParcel
    ? `PARCEL · ${kot.token_number || "TAKEAWAY"}`
    : isRealTable
      ? kot.token_number
        ? `${kot.table_name} · ${kot.token_number}`
        : `DINE-IN · ${kot.table_name}`
      : `${kot.order_type.toUpperCase()} · ${kot.token_number || "COUNTER"}`;

  const serviceBanner = isParcel
    ? `<div style="background:#0f172a;color:#fff;padding:4px 6px;font-weight:800;font-size:12px;letter-spacing:0.6px;margin:5px 0;">★ PARCEL — PACK FOR COUNTER ★</div>`
    : `<div class="sub bold" style="text-transform:uppercase;letter-spacing:0.5px;">${kot.order_type === "Dine-In" ? "DINE-IN · SERVE AT TABLE" : "COUNTER PICKUP"}</div>`;

  const rowsHtml = kot.items
    .map(
      (it) => `
      <tr>
        <td class="extrabold mono" style="width:30px;font-size:14px;">${escapeHtml(it.quantity)}x</td>
        <td class="bold" style="font-size:12.5px;">
          ${escapeHtml(it.item_name)}
          ${it.item_notes ? `<div class="note">Note: ${escapeHtml(it.item_notes)}</div>` : ""}
        </td>
      </tr>`
    )
    .join("");

  return `
    <div class="center">
      <div class="bold" style="font-size:12.5px;">${escapeHtml(restaurantName)}</div>
      <div class="badge">KOT #${escapeHtml(kot.round_number)}</div>
      ${serviceBanner}
      <div class="title" style="font-size:15px;">${escapeHtml(headerTag)}</div>
      <div class="sub mono">${escapeHtml(kot.round_code)} · ${escapeHtml(timeStr)}</div>
      ${kot.customer_name ? `<div class="sub">Guest: ${escapeHtml(kot.customer_name)}</div>` : ""}
    </div>
    <div class="hr-solid"></div>
    <table>
      <thead>
        <tr>
          <th style="width:30px;">QTY</th>
          <th>ITEM</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${
      kot.notes
        ? `<div class="hr"></div><div class="bold" style="font-size:11px;">KITCHEN NOTE:</div><div style="font-size:11px;">${escapeHtml(kot.notes)}</div>`
        : ""
    }
    <div class="hr-solid"></div>
    <div class="footer bold">--- KITCHEN ORDER TICKET ---</div>
  `;
}

/**
 * Print 80mm Kitchen Order Ticket (KOT)
 */
export function printPosKot(kot: PosKotPayload, restaurantName: string): void {
  const html = buildKotSectionHtml(kot, restaurantName);
  openThermalPrintWindow(`KOT - ${kot.round_code}`, html);
}

/**
 * Print Professional Full-Detail Restaurant Tax Invoice / Proforma Bill
 */
export function printPosReceipt(
  data: PosSessionResponse,
  restaurant: { name: string; address?: string; phone?: string; gst?: string; fssai?: string },
  options: { isProforma?: boolean; isDuplicate?: boolean; includeKot?: boolean } = {}
): void {
  const { session, bill, settlement } = data;
  const isProforma = Boolean(options.isProforma || session.payment_status !== "Completed");
  const isDuplicate = Boolean(options.isDuplicate);

  const billDateTime = formatBillDateTime(
    session.payment_confirmed_at || session.opened_at
  );

  const isRealTable = Boolean(
    session.table_name &&
      !session.table_name.toLowerCase().includes("counter / takeaway") &&
      !session.is_system_pos
  );

  const itemsList = bill.items || [];
  const totalQty = itemsList.reduce((acc, it) => acc + Number(it.quantity || 0), 0);

  const itemsHtml = itemsList
    .map(
      (it, idx) => `
      <tr>
        <td style="width:16px;" class="muted">${idx + 1}.</td>
        <td>
          <div class="bold">${escapeHtml(it.item_name)}</div>
          ${it.item_notes ? `<div class="note">${escapeHtml(it.item_notes)}</div>` : ""}
        </td>
        <td class="center mono" style="width:26px;">${escapeHtml(it.quantity)}</td>
        <td class="right mono" style="width:52px;">${money(it.unit_price)}</td>
        <td class="right mono bold" style="width:58px;">${money(it.line_total || it.unit_price * it.quantity)}</td>
      </tr>`
    )
    .join("");

  const packCharge = Number(session.packaging_charge ?? bill.packaging_charge ?? 0);
  const subtotal = Number(bill.subtotal ?? session.subtotal ?? 0);
  const discount = Number(bill.discount_amount ?? session.discount_amount ?? 0);
  const tax = Number(bill.tax_amount ?? session.tax_amount ?? 0);
  const grandTotal = Number(session.grand_total ?? bill.grand_total ?? 0);
  const guestPhone =
    session.customer_phone && session.customer_phone !== "0000000000"
      ? session.customer_phone
      : "";

  const paymentLabel = session.payment_notes?.startsWith("Split:")
    ? session.payment_notes
    : session.payment_method || "Cash";

  const html = `
    <div class="center">
      <div class="title">${escapeHtml(restaurant.name || bill.restaurant_name || "Restaurant")}</div>
      ${restaurant.address ? `<div class="sub">${escapeHtml(restaurant.address)}</div>` : ""}
      ${restaurant.phone ? `<div class="sub">Phone: ${escapeHtml(restaurant.phone)}</div>` : ""}
      ${restaurant.gst ? `<div class="sub bold">GSTIN: ${escapeHtml(restaurant.gst)}</div>` : ""}
      ${restaurant.fssai ? `<div class="sub bold">FSSAI Lic No: ${escapeHtml(restaurant.fssai)}</div>` : ""}
      <div class="badge">${isProforma ? "PROFORMA BILL" : "TAX INVOICE"}</div>
    </div>

    ${isDuplicate ? `<div class="dup">*** DUPLICATE COPY ***</div>` : ""}

    <div class="hr"></div>
    <div class="meta-grid">
      <div class="row"><span class="muted">Bill No:</span><span class="bold mono">${escapeHtml(session.session_code)}</span></div>
      <div class="row"><span class="muted">Date &amp; Time:</span><span class="bold">${escapeHtml(billDateTime)}</span></div>
      <div class="row"><span class="muted">Order Type:</span><span class="bold">${escapeHtml(session.order_type || "Counter")}${session.token_number ? ` · ${escapeHtml(session.token_number)}` : ""}</span></div>
      ${isRealTable ? `<div class="row"><span class="muted">Table:</span><span class="bold">${escapeHtml(session.table_name)}</span></div>` : ""}
      <div class="row"><span class="muted">Customer:</span><span class="bold">${escapeHtml(session.customer_name || "Walk-in")}${guestPhone ? ` (${escapeHtml(guestPhone)})` : ""}</span></div>
      <div class="row"><span class="muted">Billed By:</span><span>${escapeHtml(session.cashier_name || "Cashier")}</span></div>
    </div>

    <div class="hr"></div>
    <table>
      <thead>
        <tr>
          <th style="width:16px;">#</th>
          <th>Item</th>
          <th class="center">Qty</th>
          <th class="right">Rate</th>
          <th class="right">Amt</th>
        </tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
    </table>

    <div class="hr"></div>
    <div class="row"><span class="muted">Total Qty (${totalQty}) · Subtotal</span><span class="mono bold">${money(subtotal)}</span></div>
    ${
      discount > 0
        ? `<div class="row"><span>Discount${session.discount_reason ? ` (${escapeHtml(session.discount_reason)})` : ""}</span><span class="mono bold">-${money(discount)}</span></div>`
        : ""
    }
    ${
      tax > 0
        ? (() => {
            const netBase = Math.max(0, subtotal - discount);
            const effTaxPct = netBase > 0 ? (tax / netBase) * 100 : 5;
            const halfPct = (effTaxPct / 2).toFixed(1).replace(/\.0$/, "");
            return `
              <div class="row"><span class="muted">CGST (${halfPct}%)</span><span class="mono">${money(tax / 2)}</span></div>
              <div class="row"><span class="muted">SGST (${halfPct}%)</span><span class="mono">${money(tax / 2)}</span></div>
            `;
          })()
        : ""
    }
    ${packCharge > 0 ? `<div class="row"><span class="muted">Packaging Charges</span><span class="mono">${money(packCharge)}</span></div>` : ""}

    <div class="hr-solid"></div>
    <div class="row total-box">
      <span>GRAND TOTAL</span>
      <span class="mono">${money(grandTotal)}</span>
    </div>
    <div class="hr-solid"></div>

    ${
      !isProforma
        ? `
      <div class="pay-box">
        <div class="row">
          <span class="bold">Payment Status</span>
          <span class="paid-stamp">PAID</span>
        </div>
        <div class="row" style="margin-top:4px;">
          <span class="muted">Mode:</span>
          <span class="bold">${escapeHtml(paymentLabel)}</span>
        </div>
        ${session.payment_reference ? `<div class="row"><span class="muted">Ref / UTR:</span><span class="mono">${escapeHtml(session.payment_reference)}</span></div>` : ""}
        ${
          settlement && settlement.tendered_total > 0 && settlement.change_due > 0
            ? `<div class="row"><span class="muted">Cash Tendered:</span><span class="mono">${money(settlement.tendered_total)}</span></div>
               <div class="row bold"><span>Change Returned:</span><span class="mono">${money(settlement.change_due)}</span></div>`
            : ""
        }
      </div>
      `
        : `<div class="center bold" style="font-size:11px;margin:6px 0;">PAYMENT PENDING — PLEASE SETTLE AT COUNTER</div>`
    }

    <div class="footer">
      <div class="bold">Thank you for dining with us!</div>
      <div style="margin-top:2px;">Please visit again</div>
    </div>
    ${
      options.includeKot && data.kot
        ? `
      <div style="margin:14px 0;border-top:1.5px dashed #0f172a;text-align:center;font-size:10px;padding-top:4px;page-break-before:always;">
        ✂ --- CUT HERE · KITCHEN KOT --- ✂
      </div>
      ${buildKotSectionHtml(data.kot, restaurant.name || bill.restaurant_name || "Restaurant")}
    `
        : ""
    }
  `;

    openThermalPrintWindow(`${isProforma ? "Bill" : "Invoice"} - ${session.session_code}`, html);
}

/**
 * Print 80mm Shift Close / Day-End Summary (Z-Report)
 */
export function printPosDayEndReport(
  report: {
    period: string;
    date: string;
    totalSales: number;
    totalOrders: number;
    avgBill: number;
    cashSales: number;
    cashBills: number;
    upiSales: number;
    upiBills: number;
    cardSales: number;
    cardBills: number;
    topProducts?: Array<{ name: string; count: number; revenue: number }>;
  },
  restaurant: { name: string; address?: string; phone?: string; gst?: string; fssai?: string }
): void {
  const now = new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const html = `
    <div class="center">
      <div class="title">${escapeHtml(restaurant.name || "Restaurant")}</div>
      ${restaurant.address ? `<div class="sub">${escapeHtml(restaurant.address)}</div>` : ""}
      ${restaurant.phone ? `<div class="sub">Phone: ${escapeHtml(restaurant.phone)}</div>` : ""}
      ${restaurant.gst ? `<div class="sub bold">GSTIN: ${escapeHtml(restaurant.gst)}</div>` : ""}
      ${restaurant.fssai ? `<div class="sub bold">FSSAI: ${escapeHtml(restaurant.fssai)}</div>` : ""}
      <div class="badge" style="background:#0f172a;color:#fff;">SHIFT CLOSE · Z-REPORT</div>
      <div class="sub bold">${escapeHtml(report.period.toUpperCase())} · Printed: ${escapeHtml(now)}</div>
    </div>
    <div class="hr-solid"></div>
    <div class="meta-grid">
      <div class="row"><span class="muted">Report Date:</span><span class="bold mono">${escapeHtml(report.date)}</span></div>
      <div class="row"><span class="muted">Total Bills Generated:</span><span class="bold mono">${escapeHtml(report.totalOrders)}</span></div>
      <div class="row"><span class="muted">Average Ticket Size:</span><span class="bold mono">${money(report.avgBill)}</span></div>
    </div>
    <div class="hr-solid"></div>
    <div class="row total-box">
      <span>NET TOTAL SALES</span>
      <span class="mono">${money(report.totalSales)}</span>
    </div>
    <div class="hr-solid"></div>
    <div class="bold" style="font-size:11px;margin:4px 0;">PAYMENT RECONCILIATION</div>
    <div class="meta-grid">
      <div class="row"><span class="bold">Cash in Drawer (${report.cashBills} bills):</span><span class="bold mono">${money(report.cashSales)}</span></div>
      <div class="row"><span>UPI / Digital (${report.upiBills} bills):</span><span class="mono">${money(report.upiSales)}</span></div>
      <div class="row"><span>Card / EDC (${report.cardBills} bills):</span><span class="mono">${money(report.cardSales)}</span></div>
    </div>
    ${
      report.topProducts && report.topProducts.length > 0
        ? `
      <div class="hr"></div>
      <div class="bold" style="font-size:11px;margin:4px 0;">TOP SELLING DISHES</div>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th class="center">Qty</th>
            <th class="right">Revenue</th>
          </tr>
        </thead>
        <tbody>
          ${report.topProducts
            .slice(0, 5)
            .map(
              (p) => `
            <tr>
              <td>${escapeHtml(p.name)}</td>
              <td class="center mono">${escapeHtml(p.count)}</td>
              <td class="right mono">${money(p.revenue)}</td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>
      `
        : ""
    }
    <div class="hr-solid"></div>
    <div class="footer bold">
      <div>--- END OF SHIFT REPORT ---</div>
      <div style="margin-top:24px;display:flex;justify-content:space-between;font-size:9px;">
        <span>_____________________<br>Cashier Signature</span>
        <span>_____________________<br>Manager Signature</span>
      </div>
    </div>
  `;

  openThermalPrintWindow(`Z-Report - ${report.period}`, html);
}
