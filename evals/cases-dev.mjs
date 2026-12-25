import { inr, itemsTable, sum } from "./html.mjs";

// dev-11, dev-12 and dev-13 began as held-out documents. Their first score exposed three bugs, so they
// moved here when the bugs were fixed, and holdout-11 and holdout-13 took their place.

const lineColumns = [
  ["description", "Description", "text"],
  ["quantity", "Qty", "number"],
  ["rate", "Rate", "currency"],
  ["amount", "Amount", "currency"],
];

const invoice = (spec) => ({ language: "en", type: "invoice", typeLabel: "Invoice", ...spec });

const rows1 = [
  ["Cotton bedsheet, double", 12, 850, 10200],
  ["Pillow cover, pair", 30, 140, 4200],
  ["Table runner", 8, 325, 2600],
];
const rows2 = [
  ["Wheat flour 10 kg", 5, 420, 2100],
  ["Mustard oil 1 l", 12, 165, 1980],
];
const rows8 = Array.from({ length: 34 }, (_, index) => [
  `Hex bolt M${String(6 + index)}`,
  10 + index,
  15 + index,
  (10 + index) * (15 + index),
]);
const total8 = rows8.reduce((total, row) => total + row[3], 0);

export const devCases = [
  invoice({
    id: "dev-01-gst-invoice",
    note: "Plain GST invoice with split CGST and SGST.",
    fields: [
      ["invoice_number", "Invoice No", "identifier", "MT/26-27/0418"],
      ["invoice_date", "Invoice Date", "date", "2026-11-18"],
      ["seller_gstin", "GSTIN", "identifier", "29AAKCM4821P1Z6"],
      ["buyer", "Bill To", "text", "Lakeview Guest House"],
      ["taxable", "Taxable Value", "currency", 17000],
      ["cgst", "CGST", "currency", 425],
      ["sgst", "SGST", "currency", 425],
      ["total", "Grand Total", "currency", 17850],
      ["purchase_order", "PO Number", "identifier", null],
    ],
    tables: [{ id: "items", label: "Items", columns: lineColumns, rows: rows1 }],
    html: `<h1>Tax Invoice</h1><div class="row"><div><b>Malnad Textiles</b><br>14 Weavers Street, Hassan 573201<br>GSTIN: 29AAKCM4821P1Z6</div><div>Invoice No: MT/26-27/0418<br>Invoice Date: 18/11/2026</div></div><p>Bill To: Lakeview Guest House<br>7 Boat Road, Madikeri 571201</p>${itemsTable(["Description", "Qty", "Rate", "Amount"], rows1)}${sum(
      [
        ["Taxable Value", inr(17000)],
        ["CGST", inr(425)],
        ["SGST", inr(425)],
        ["Grand Total", `₹${inr(17850)}`],
      ],
    )}`,
  }),
  invoice({
    id: "dev-02-bilingual-invoice",
    language: "hi",
    note: "Hindi and English labels, Hindi names, Latin digits.",
    fields: [
      ["invoice_number", "बिल संख्या", "identifier", "GK-2091"],
      ["invoice_date", "दिनांक", "date", "2026-10-27"],
      ["seller", "विक्रेता", "text", "गुप्ता किराना भंडार"],
      ["customer", "ग्राहक", "text", "राम प्रसाद शर्मा"],
      ["total", "कुल राशि", "currency", 4080],
      ["due_date", "Due Date", "date", null],
    ],
    tables: [{ id: "items", label: "Items", columns: lineColumns, rows: rows2 }],
    html: `<h1>बिल / Invoice</h1><div class="row"><div>विक्रेता: गुप्ता किराना भंडार</div><div>बिल संख्या: GK-2091<br>दिनांक: 27-10-2026</div></div><p>ग्राहक: राम प्रसाद शर्मा</p>${itemsTable(["Description", "Qty", "Rate", "Amount"], rows2)}${sum([["कुल राशि", `₹${inr(4080)}`]])}`,
  }),
  invoice({
    id: "dev-03-hindi-digits",
    language: "hi",
    note: "Amounts and date written in Devanagari digits.",
    fields: [
      ["receipt_number", "रसीद क्रमांक", "identifier", "५२७"],
      ["receipt_date", "दिनांक", "date", "2026-12-15"],
      ["name", "नाम", "text", "सीता देवी"],
      ["amount", "राशि", "currency", 11800],
      ["balance", "शेष", "currency", 2450],
    ],
    html: `<h1>भुगतान रसीद</h1><p>रसीद क्रमांक: ५२७</p><p>दिनांक: १५ दिसंबर २०२६</p><p>नाम: सीता देवी</p><p>राशि: ₹११,८००</p><p>शेष: ₹२,४५०</p>`,
  }),
  invoice({
    id: "dev-04-lakh-grouping",
    note: "Indian digit grouping and an ambiguous day/month date settled by a second date.",
    fields: [
      ["invoice_number", "Invoice Number", "identifier", "SVE-7730"],
      ["invoice_date", "Invoice Date", "date", "2026-12-05"],
      ["due_date", "Due Date", "date", "2026-12-20"],
      ["subtotal", "Sub Total", "currency", 1240000],
      ["igst", "IGST", "currency", 223200],
      ["total", "Total", "currency", 1463200],
      ["advance", "Advance Paid", "currency", null],
    ],
    html: `<h1>INVOICE</h1><p><b>Sahyadri Valve Engineers</b>, Kolhapur</p><p>Invoice Number: SVE-7730</p><p>Invoice Date: 05/12/2026</p><p>Due Date: 20/12/2026</p><p>Supply and fitting of 4 gate valves, 300 mm, as per site measurement.</p>${sum(
      [
        ["Sub Total", `₹ ${inr(1240000)}`],
        ["IGST", `₹ ${inr(223200)}`],
        ["Total", `₹ ${inr(1463200)}`],
      ],
    )}`,
  }),
  {
    id: "dev-05-purchase-order",
    language: "en",
    type: "purchase_order",
    typeLabel: "Purchase Order",
    note: "Two address blocks side by side.",
    fields: [
      ["po_number", "PO Number", "identifier", "PO-55218"],
      ["order_date", "Order Date", "date", "2026-09-30"],
      ["vendor_address", "Vendor", "address", "Kaveri Paper Mills 22 Mill Road Erode 638001"],
      [
        "ship_address",
        "Ship To",
        "address",
        "Nimbus Learning Centre 9 Church Street Bengaluru 560001",
      ],
      ["contact_email", "Contact", "email", "stores@nimbuslearning.example"],
      ["contact_phone", "Phone", "phone", "+91 80 5550 1420"],
      ["order_value", "Order Value", "currency", 38640],
    ],
    html: `<h1>Purchase Order</h1><div class="row"><div>PO Number: PO-55218</div><div>Order Date: 30 Sep 2026</div></div><br><div class="row"><div><b>Vendor</b><br>Kaveri Paper Mills<br>22 Mill Road<br>Erode 638001</div><div><b>Ship To</b><br>Nimbus Learning Centre<br>9 Church Street<br>Bengaluru 560001</div></div><br><p>Contact: stores@nimbuslearning.example<br>Phone: +91 80 5550 1420</p>${sum([["Order Value", `INR ${inr(38640)}`]])}`,
  },
  {
    id: "dev-06-till-receipt",
    language: "en",
    type: "receipt",
    typeLabel: "Receipt",
    note: "Narrow monospaced till receipt with close quantities and prices.",
    fields: [
      ["store", "Store", "text", "Corner Brew Cafe"],
      ["bill_number", "Bill No", "identifier", "00871"],
      ["bill_date", "Date", "date", "2026-11-23"],
      ["subtotal", "Subtotal", "currency", 610],
      ["tax", "GST 5%", "currency", 30.5],
      ["total", "Total", "currency", 640.5],
      ["tip", "Tip", "currency", null],
    ],
    tables: [
      {
        id: "items",
        label: "Items",
        columns: [lineColumns[0], lineColumns[1], lineColumns[3]],
        rows: [
          ["Filter coffee", 3, 180],
          ["Masala dosa", 2, 240],
          ["Fresh lime soda", 2, 190],
        ],
      },
    ],
    html: `<div class="receipt"><p><b>Corner Brew Cafe</b><br>Bill No: 00871<br>Date: 23/11/2026</p><div><span>Filter coffee</span><span>3</span><span>180.00</span></div><div><span>Masala dosa</span><span>2</span><span>240.00</span></div><div><span>Fresh lime soda</span><span>2</span><span>190.00</span></div><br><div><span>Subtotal</span><span>610.00</span></div><div><span>GST 5%</span><span>30.50</span></div><div><span>Total</span><span>640.50</span></div></div>`,
  },
  {
    id: "dev-07-service-agreement",
    language: "en",
    type: "contract",
    typeLabel: "Contract",
    note: "Values sit inside sentences, with no label next to them.",
    fields: [
      ["client", "Client", "text", "Bluefin Logistics Private Limited"],
      ["provider", "Service Provider", "text", "Asha Menon Consulting"],
      ["start_date", "Start Date", "date", "2026-10-15"],
      ["monthly_fee", "Monthly Fee", "currency", 95000],
      ["notice_days", "Notice Period", "number", 45],
      ["liability_cap", "Liability Cap", "currency", null],
    ],
    html: `<h1>Service Agreement</h1><p>This agreement is made between Bluefin Logistics Private Limited (the client) and Asha Menon Consulting (the service provider), and starts on 15 October 2026.</p><p>The client will pay a fee of INR 95,000 for each calendar month, within seven days of receiving an invoice.</p><p>Either party may end this agreement by giving 45 days of written notice to the other.</p>`,
  },
  invoice({
    id: "dev-08-two-page-invoice",
    note: "Thirty four rows over two pages; the totals are on page 2.",
    fields: [
      ["invoice_number", "Invoice No", "identifier", "FX-3390"],
      ["invoice_date", "Invoice Date", "date", "2026-08-29"],
      ["total", "Amount Payable", "currency", total8],
      ["terms", "Payment Terms", "text", "Net 30 days from invoice date"],
    ],
    tables: [{ id: "items", label: "Items", columns: lineColumns, rows: rows8 }],
    html: `<h1>Fastenex Supply</h1><p>Invoice No: FX-3390<br>Invoice Date: 29 August 2026</p>${itemsTable(["Description", "Qty", "Rate", "Amount"], rows8)}<div class="break">${sum([["Amount Payable", inr(total8)]])}<p>Payment Terms: Net 30 days from invoice date</p></div>`,
  }),
  {
    id: "dev-09-bank-statement",
    language: "en",
    type: "bank_statement",
    typeLabel: "Bank Statement",
    note: "Opening and closing balances are easy to swap.",
    fields: [
      ["holder", "Account Holder", "text", "Devika Rao"],
      ["period_start", "From", "date", "2026-11-01"],
      ["period_end", "To", "date", "2026-11-30"],
      ["opening_balance", "Opening Balance", "currency", 42310.75],
      ["closing_balance", "Closing Balance", "currency", 51164.25],
    ],
    tables: [
      {
        id: "transactions",
        label: "Transactions",
        columns: [
          ["date", "Date", "date"],
          ["details", "Details", "text"],
          ["debit", "Debit", "currency"],
          ["credit", "Credit", "currency"],
          ["balance", "Balance", "currency"],
        ],
        rows: [
          ["2026-11-14", "Rent transfer", 18000, null, 24310.75],
          ["2026-11-21", "Salary credit", null, 32000, 56310.75],
          ["2026-11-28", "Electricity bill", 5146.5, null, 51164.25],
        ],
      },
    ],
    html: `<h1>Account Statement</h1><p>Account Holder: Devika Rao</p><div class="row"><div>From: 01 Nov 2026</div><div>To: 30 Nov 2026</div></div><p>Opening Balance: 42,310.75</p>${itemsTable(
      ["Date", "Details", "Debit", "Credit", "Balance"],
      [
        ["14/11/2026", "Rent transfer", 18000, "", 24310.75],
        ["21/11/2026", "Salary credit", "", 32000, 56310.75],
        ["28/11/2026", "Electricity bill", 5146.5, "", 51164.25],
      ],
    )}<p>Closing Balance: 51,164.25</p>`,
  },
  invoice({
    id: "dev-10-conflicting-total",
    note: "The document contradicts itself: page 2 repeats the total with another amount.",
    conflict: ["total"],
    fields: [
      ["invoice_number", "Invoice No", "identifier", "HR-118"],
      ["invoice_date", "Invoice Date", "date", "2026-07-22"],
      ["total", "Invoice Total", "currency", 11800],
    ],
    html: `<h1>Harbour Repairs</h1><p>Invoice No: HR-118</p><p>Invoice Date: 22 July 2026</p><p>Hull inspection and repainting, two days on site.</p><p>Invoice Total: 11,800.00</p><div class="break"><p>Remittance slip</p><p>Invoice No: HR-118</p><p>Invoice Total: 12,800.00</p></div>`,
  }),
  {
    id: "dev-11-salary-slip",
    language: "en",
    type: "payslip",
    typeLabel: "Salary Slip",
    note: "Earnings and deductions run side by side on the same rows.",
    fields: [
      ["employee", "Employee Name", "text", "Farhan Qureshi"],
      ["employee_id", "Employee ID", "identifier", "E-2207"],
      ["basic", "Basic", "currency", 30000],
      ["hra", "HRA", "currency", 12000],
      ["pf", "Provident Fund", "currency", 3600],
      ["professional_tax", "Professional Tax", "currency", 200],
      ["net_pay", "Net Pay", "currency", 38200],
      ["bonus", "Bonus", "currency", null],
    ],
    html: `<h1>Salary Slip, November 2026</h1><p>Employee Name: Farhan Qureshi<br>Employee ID: E-2207</p><table><tr><th>Earnings</th><th class="n">Amount</th><th>Deductions</th><th class="n">Amount</th></tr><tr><td>Basic</td><td class="n">30,000.00</td><td>Provident Fund</td><td class="n">3,600.00</td></tr><tr><td>HRA</td><td class="n">12,000.00</td><td>Professional Tax</td><td class="n">200.00</td></tr></table>${sum([["Net Pay", inr(38200)]])}`,
  },
  {
    id: "dev-12-offer-letter",
    language: "en",
    type: "letter",
    typeLabel: "Offer Letter",
    note: "Prose with two dates and two amounts.",
    fields: [
      ["candidate", "Candidate", "text", "Ishita Kulkarni"],
      ["role", "Role", "text", "Quality Analyst"],
      ["joining_date", "Joining Date", "date", "2027-01-18"],
      ["reply_by", "Reply By", "date", "2026-12-28"],
      ["annual_salary", "Annual Salary", "currency", 720000],
      ["joining_bonus", "Joining Bonus", "currency", 50000],
    ],
    html: `<h1>Offer of Employment</h1><p>Dear Ishita Kulkarni,</p><p>We are pleased to offer you the role of Quality Analyst at Fernhill Foods. Your first day will be 18 January 2027.</p><p>Your salary will be INR 7,20,000 a year, and you will receive a one-time joining bonus of INR 50,000 with your first pay.</p><p>Please reply by 28 December 2026.</p>`,
  },
  {
    id: "dev-13-insurance-letter",
    language: "en",
    type: "letter",
    typeLabel: "Insurance Letter",
    note: "A short table of labelled facts under a page of prose.",
    fields: [
      ["policy_number", "Policy Number", "identifier", "HLT-884-2093"],
      ["holder", "Policy Holder", "text", "Suresh Pillai"],
      ["renewal_date", "Renewal Date", "date", "2027-02-01"],
      ["sum_insured", "Sum Insured", "currency", 1000000],
      ["premium", "Annual Premium", "currency", 18750],
      ["claim_limit", "Claim Limit", "currency", null],
    ],
    html: `<h1>Your policy is due for renewal</h1><p>Dear Suresh Pillai,</p><p>Thank you for staying with Banyan Health Cover. Your cover continues without a break if we receive the premium before the renewal date below. Nothing else about the policy changes this year.</p><table><tr><td>Policy Number</td><td>HLT-884-2093</td></tr><tr><td>Policy Holder</td><td>Suresh Pillai</td></tr><tr><td>Renewal Date</td><td>1 February 2027</td></tr><tr><td>Sum Insured</td><td>₹10,00,000</td></tr><tr><td>Annual Premium</td><td>₹18,750</td></tr></table>`,
  },
];
