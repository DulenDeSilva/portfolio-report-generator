import { formatAddresseeLines } from "./format.js";
import { resolveLetterBodyFont } from "./letterFont.js";
import type { AuditLetterModel, LetterInvestmentLine, LetterProductSection } from "./types.js";
import { DEBENTURE_HOLDER, MSPS_LETTERHEAD } from "./types.js";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function addresseeBlock(model: AuditLetterModel): string {
  return formatAddresseeLines(model.addressee).map((line) => esc(line)).join("<br/>");
}

function debentureBlocks(section: LetterProductSection): string {
  const issues = (section.issues ?? [])
    .map(
      (issue) => `
      <p>
        <strong>${esc(issue.title)}</strong><br/>
        Rs.${esc(issue.quantityDisplay)} (Rs. 100/- per debenture)<br/>
        Interest Rate Applicable – ${esc(issue.rateDisplay)} p.a.<br/>
        Trustee to the Issue – ${esc(issue.trustee || "________________")}
      </p>`,
    )
    .join("");
  return `<h4>${esc(section.title)}</h4>${issues}`;
}

function treasuryBondLine(section: LetterProductSection): string {
  return `<p><strong>Treasury Bonds (Face Value)</strong> = Rs. ${esc(section.faceValueDisplay ?? "")}</p>`;
}

function accountTable(section: LetterProductSection): string {
  const rows = (section.accounts ?? [])
    .map(
      (account) => `
      <tr>
        <td>${esc(account.accountType)}</td>
        <td>${esc(account.accountNumber)}</td>
        <td class="num">${esc(account.amountDisplay)}</td>
      </tr>`,
    )
    .join("");
  return `
    <table class="inv">
      <thead>
        <tr>
          <th>Account Type</th>
          <th>Account Number</th>
          <th>Amount (Rs.)</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function cdsTable(section: LetterProductSection): string {
  const rows = (section.cdsRows ?? [])
    .map(
      (row) => `
      <tr>
        <td>${esc(row.issueYear)}</td>
        <td>${esc(row.institute)}</td>
        <td class="num">${esc(row.couponRate)}</td>
        <td>${esc(row.maturityDate)}</td>
        <td class="num">${esc(row.balance)}</td>
      </tr>`,
    )
    .join("");
  return `
    <table class="inv">
      <thead>
        <tr>
          <th>Debenture Issue year</th>
          <th>Institute</th>
          <th>Coupon Rate</th>
          <th>Maturity Date</th>
          <th>Balance</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function investmentTable(section: LetterProductSection): string {
  if (section.product === "account") return accountTable(section);
  if (section.product === "debenture") return debentureBlocks(section);
  if (section.product === "tbond") return treasuryBondLine(section);
  if (section.product === "cds") return cdsTable(section);
  const refHeader = section.product === "repo" ? "Ref No." : "Account No.";
  const rows = section.lines
    .map(
      (line: LetterInvestmentLine) => `
      <tr>
        <td>${esc(line.investType)}</td>
        <td>${esc(line.accountOrRef)}</td>
        <td>${esc(line.depositDate)}</td>
        <td>${esc(line.maturityDate)}</td>
        <td class="num">${esc(line.amountDisplay)}</td>
        <td class="num">${esc(line.rateDisplay)}</td>
      </tr>`,
    )
    .join("");
  return `
    <h4>${esc(section.title)}</h4>
    <table class="inv">
      <thead>
        <tr>
          <th>Invest. Type</th>
          <th>${refHeader}</th>
          <th>Date of Deposit</th>
          <th>Date of Maturity</th>
          <th>Amount (Rs.)</th>
          <th>Rate</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

export function renderAuditLetterHtml(model: AuditLetterModel): string {
  const auditorLines = [model.auditor.name, ...model.auditor.addressLines].filter(Boolean);
  const tables = model.sections.map(investmentTable).join("");
  const bodyFont = resolveLetterBodyFont(model.bodyFont);
  const isCds = model.product === "cds";
  const hasDebentures = model.sections.some((section) => section.product === "debenture");
  const holderBlock = isCds
    ? `<p class="holder"><span class="holder-label"><strong>Account Holder’s Name :-</strong></span><span class="holder-value">${esc(DEBENTURE_HOLDER.name)}<br/>${esc(DEBENTURE_HOLDER.careOf)}</span></p>
<p><strong>CDS Account No. :-</strong> ${esc(DEBENTURE_HOLDER.cdsAccountNo)}</p>`
    : hasDebentures
      ? `<p><strong>Debenture Holder’s Name :-</strong> ${esc(DEBENTURE_HOLDER.name)}<br/>${esc(DEBENTURE_HOLDER.careOf)}<br/>
<strong>CDS Account No. :-</strong> ${esc(DEBENTURE_HOLDER.cdsAccountNo)}</p>`
      : "";
  const slipAccount = hasDebentures ? `<p>${esc(DEBENTURE_HOLDER.slipAccount)}</p>` : "";
  const auditorBlockHtml = `<p><strong>Postal address of ${esc(model.auditor.name)}:</strong><br/>
      ${auditorLines.map(esc).join("<br/>")}
    </p>
    <p><strong>Email address of MSPS:</strong><br/>${esc(model.mspsEmail)}</p>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  @page { size: A4; margin: 1.5cm 1.5cm 1.5cm 2cm; }
  body { font-family: "Times New Roman", Times, serif; color: #111; margin: 0; padding: 24px 24px 24px 2cm; max-width: 800px; }
  .letterhead { border-bottom: 1px solid #ccc; padding-bottom: 12px; margin-bottom: 16px; text-align: center; font-family: "Times New Roman", Times, serif; }
  .letterhead h1 { font-family: "Old English Text MT", serif; font-weight: normal; font-size: 28px; margin: 0 0 4px; }
  .letterhead .sub { font-size: 13px; margin: 0 0 8px; }
  .addr-right { text-align: right; font-size: 12px; line-height: 1.35; white-space: pre-line; }
  .letter-content { font-family: ${bodyFont.css}; font-size: ${bodyFont.sizePt}pt; }
  .letter-content p { margin: 8px 0; line-height: 1.45; }
  .meta { margin: 12px 0; }
  .letter-meta .blank { height: 1.15em; }
  .urgent { font-weight: 700; letter-spacing: 0.04em; text-align: center; }
  .subject { font-weight: 700; margin: 16px 0 8px; text-decoration: underline; }
  .body p { line-height: 1.45; margin: 8px 0; }
  table.inv { width: 100%; border-collapse: collapse; font-size: ${bodyFont.tableSizePt}pt; margin: 8px 0 16px; }
  table.inv th, table.inv td { border: 1px solid #333; padding: 4px 6px; text-align: left; }
  table.inv .num { text-align: right; }
  .slip { margin-top: 28px; padding-top: 16px; border-top: 1px dashed #666; }
  .sig { margin-top: 28px; }
  h4 { margin: 12px 0 6px; }
  .holder { display: flex; gap: 0.45em; align-items: flex-start; }
  .holder-label { white-space: nowrap; }
  .holder-value { white-space: pre; }
</style>
</head>
<body>
  <div class="letterhead">
    <div>
      <h1>${esc(MSPS_LETTERHEAD.title)}</h1>
      <p class="sub">${esc(MSPS_LETTERHEAD.trustees)}</p>
    </div>
    <div class="addr-right">${MSPS_LETTERHEAD.addressLines.map(esc).join("<br/>")}<br/>
${MSPS_LETTERHEAD.phones.map(esc).join("<br/>")}<br/>
${esc(MSPS_LETTERHEAD.website)}</div>
  </div>

  <div class="letter-content">
  <div class="meta letter-meta">
    <div>${esc(model.letterDateLabel)}</div>
    <div class="blank"></div>
    <div>Private &amp; Confidential</div>
    <div class="blank"></div>
    <div class="urgent">URGENT</div>
    <div class="blank"></div>
    <div class="blank"></div>
    <div>Our Ref. ${esc(model.ourRef)}</div>
  </div>

  <div class="meta">${addresseeBlock(model)}</div>

  <p>Dear ${esc(model.addressee.salutation || "Sir / Madam")},</p>

  <div class="subject">
    Audit Confirmation of Balance due to Mercantile Service Provident Society<br/>
    as at ${esc(model.asAtLabel)}
  </div>

  <div class="body">
    <p>
      Please return the attached slip directly to our Auditors M/s ${esc(model.auditor.name)}
      with a copy to us indicating whether or not you agree with the balance shown below.
      In the event of disagreement, please record the balance shown in your records and provide
      the Auditors with details of the difference.
    </p>
    ${isCds ? `${holderBlock}${auditorBlockHtml}` : `${auditorBlockHtml}${holderBlock}`}
  </div>

  <div class="sig">
    <p>Yours faithfully,</p>
    <p style="margin-top:48px">-/rp</p>
  </div>

  <div class="slip">
    <p><strong>To:</strong> M/s. ${esc(model.auditor.name)}<br/>
      ${model.auditor.addressLines.map(esc).join("<br/>")}
    </p>
    <p><strong>From:</strong><br/>${addresseeBlock(model)}</p>
    <p>Dear Sir,</p>
    <div class="subject">
      Audit Confirmation of Balance due to Mercantile Service Provident Society<br/>
      as at ${esc(model.asAtLabel)}
    </div>
    ${slipAccount}
    <p>Please strike out A or B.</p>
    <p><strong>A</strong> We confirm that the balance due to the above Provident Society as at date above was</p>
    ${tables}
    <p><strong>B</strong> According to our records, the amount due by us to / due to us by*<br/>
      the above Provident Society as at the above date was &nbsp;&nbsp;&nbsp; LKR.<br/>
      (See details of difference attached / overleaf).
    </p>
    <div class="sig">
      <p>Yours faithfully,</p>
      <p>Signature :</p>
      <p>Position :</p>
      <p>Date :</p>
    </div>
  </div>
  </div>
</body>
</html>`;
}
