import { cards, inr, itemsTable, sum } from "./html.mjs";

// Written before any grounding change was made and scored only at the end.
// Do not tune the code against these files. If one is opened to debug a
// failure, move it to cases-dev.mjs and write a new one.
const lines = [
  ["description", "Particulars", "text"],
  ["quantity", "Quantity", "number"],
  ["amount", "Amount", "currency"],
];

export const holdoutCases = [
  {
    id: "holdout-01-card-invoice",
    language: "en",
    type: "invoice",
    typeLabel: "Invoice",
    note: "Labels sit above their values in a card grid.",
    fields: [
      ["invoice_number", "Invoice number", "identifier", "PXL-20418"],
      ["issued", "Issued", "date", "2026-12-14"],
      ["due", "Due", "date", "2027-01-13"],
      ["client", "Client", "text", "Terrace Garden Restaurants"],
      ["subtotal", "Subtotal", "currency", 64000],
      ["tax", "Tax", "currency", 11520],
      ["amount_due", "Amount due", "currency", 75520],
      ["discount", "Discount", "currency", null],
    ],
    tables: [
      {
        id: "items",
        label: "Work",
        columns: [lines[0], lines[1], lines[2]],
        rows: [
          ["Menu photography", 2, 40000],
          ["Photo retouching", 24, 24000],
        ],
      },
    ],
    html: `<h1>Pixel &amp; Thyme Studio</h1>${cards([
      ["Invoice number", "PXL-20418"],
      ["Issued", "14 Dec 2026"],
      ["Due", "13 Jan 2027"],
      ["Client", "Terrace Garden Restaurants"],
    ])}${itemsTable(
      ["Particulars", "Quantity", "Amount"],
      [
        ["Menu photography", 2, 40000],
        ["Photo retouching", 24, 24000],
      ],
    )}${sum([
      ["Subtotal", inr(64000)],
      ["Tax", inr(11520)],
      ["Amount due", inr(75520)],
    ])}`,
  },
  {
    id: "holdout-02-electricity-bill",
    language: "en",
    type: "utility_bill",
    typeLabel: "Utility Bill",
    note: "Meter readings and money share the page.",
    fields: [
      ["consumer_number", "Consumer No", "identifier", "4471902836"],
      ["bill_date", "Bill Date", "date", "2026-11-26"],
      ["previous_reading", "Previous Reading", "number", 18452],
      ["current_reading", "Current Reading", "number", 18791],
      ["units", "Units Consumed", "number", 339],
      ["fixed_charge", "Fixed Charge", "currency", 210],
      ["energy_charge", "Energy Charge", "currency", 2373],
      ["amount_payable", "Amount Payable", "currency", 2583],
      ["arrears", "Arrears", "currency", null],
    ],
    html: `<h1>Electricity Bill</h1><div class="row"><div>Consumer No: 4471902836<br>Bill Date: 26-11-2026</div><div>Meter type: Single phase</div></div><br><table><tr><td>Previous Reading</td><td class="n">18452</td></tr><tr><td>Current Reading</td><td class="n">18791</td></tr><tr><td>Units Consumed</td><td class="n">339</td></tr><tr><td>Fixed Charge</td><td class="n">210.00</td></tr><tr><td>Energy Charge</td><td class="n">2,373.00</td></tr><tr><td>Amount Payable</td><td class="n">2,583.00</td></tr></table>`,
  },
  {
    id: "holdout-03-delivery-challan",
    language: "en",
    type: "delivery_note",
    typeLabel: "Delivery Challan",
    note: "Mostly identifiers and quantities, no money.",
    fields: [
      ["challan_number", "Challan No", "identifier", "DC/1187"],
      ["challan_date", "Dated", "date", "2026-10-19"],
      ["vehicle", "Vehicle No", "identifier", "KA 05 MJ 7214"],
      ["consignee", "Consignee", "address", "Orchid Public School Ring Road Mysuru 570017"],
      ["packages", "Total Packages", "number", 57],
      ["driver_phone", "Driver Mobile", "phone", "90000 12345"],
    ],
    tables: [
      {
        id: "goods",
        label: "Goods",
        columns: [lines[0], lines[1]],
        rows: [
          ["Classroom chairs", 40],
          ["Writing desks", 15],
          ["Notice boards", 2],
        ],
      },
    ],
    html: `<h1>Delivery Challan</h1><div class="row"><div>Challan No: DC/1187<br>Dated: 19.10.2026</div><div>Vehicle No: KA 05 MJ 7214<br>Driver Mobile: 90000 12345</div></div><br><p><b>Consignee</b><br>Orchid Public School<br>Ring Road<br>Mysuru 570017</p>${itemsTable(
      ["Particulars", "Quantity"],
      [
        ["Classroom chairs", 40],
        ["Writing desks", 15],
        ["Notice boards", 2],
      ],
    )}<p>Total Packages: 57</p>`,
  },
  {
    id: "holdout-05-hindi-invoice",
    language: "hi",
    type: "invoice",
    typeLabel: "चालान",
    note: "Hindi throughout, with Devanagari digits in the table.",
    fields: [
      ["invoice_number", "चालान संख्या", "identifier", "VS-644"],
      ["invoice_date", "तारीख", "date", "2026-11-17"],
      ["buyer", "खरीदार", "text", "मोहन लाल वर्मा"],
      ["address", "पता", "text", "गांधी मार्ग, जयपुर"],
      ["tax", "कर", "currency", 540],
      ["total", "कुल योग", "currency", 5040],
      ["phone", "फ़ोन", "phone", null],
    ],
    tables: [
      {
        id: "items",
        label: "सामान",
        columns: [
          ["description", "विवरण", "text"],
          ["quantity", "मात्रा", "number"],
          ["amount", "राशि", "currency"],
        ],
        rows: [
          ["सूती कपड़ा", 6, 3000],
          ["ऊनी शॉल", 3, 1500],
        ],
      },
    ],
    html: `<h1>विजय स्टोर्स</h1><div class="row"><div>चालान संख्या: VS-644</div><div>तारीख: १७ नवंबर २०२६</div></div><p>खरीदार: मोहन लाल वर्मा<br>पता: गांधी मार्ग, जयपुर</p><table><tr><th>विवरण</th><th class="n">मात्रा</th><th class="n">राशि</th></tr><tr><td>सूती कपड़ा</td><td class="n">६</td><td class="n">३,०००</td></tr><tr><td>ऊनी शॉल</td><td class="n">३</td><td class="n">१,५००</td></tr></table>${sum(
      [
        ["कर", "₹५४०"],
        ["कुल योग", "₹५,०४०"],
      ],
    )}`,
  },
  {
    id: "holdout-06-quotation",
    language: "en",
    type: "quotation",
    typeLabel: "Quotation",
    note: "Three option prices that look alike.",
    fields: [
      ["quote_number", "Quotation Ref", "identifier", "QTN-0932-B"],
      ["quote_date", "Date", "date", "2026-10-31"],
      ["valid_until", "Valid Until", "date", "2026-11-15"],
      ["basic_price", "Basic Plan", "currency", 145000],
      ["standard_price", "Standard Plan", "currency", 154000],
      ["premium_price", "Premium Plan", "currency", 245000],
      ["email", "Email", "email", "sales@rooftopsolar.example"],
    ],
    html: `<h1>Rooftop Solar Works</h1><p>Quotation Ref: QTN-0932-B<br>Date: 31 October 2026<br>Valid Until: 15 November 2026</p><table><tr><td>Basic Plan</td><td>3 kW, 6 panels</td><td class="n">1,45,000.00</td></tr><tr><td>Standard Plan</td><td>4 kW, 8 panels</td><td class="n">1,54,000.00</td></tr><tr><td>Premium Plan</td><td>6 kW, 12 panels</td><td class="n">2,45,000.00</td></tr></table><p>Email: sales@rooftopsolar.example</p>`,
  },
  {
    id: "holdout-07-us-invoice",
    language: "en",
    type: "invoice",
    typeLabel: "Invoice",
    note: "US date order and dollar amounts.",
    fields: [
      ["invoice_number", "Invoice #", "identifier", "10076"],
      ["invoice_date", "Invoice Date", "date", "2026-11-24"],
      ["due_date", "Due Date", "date", "2026-12-08"],
      ["bill_to", "Bill To", "text", "Maple Street Dental"],
      ["subtotal", "Subtotal", "currency", 1980],
      ["sales_tax", "Sales Tax", "currency", 163.35],
      ["balance_due", "Balance Due", "currency", 2143.35],
    ],
    html: `<h1>Granite Peak Cleaning Co.</h1><div class="row"><div>Bill To: Maple Street Dental<br>410 Maple Street, Boise, ID 83702</div><div>Invoice #: 10076<br>Invoice Date: 11/24/2026<br>Due Date: 12/08/2026</div></div>${sum(
      [
        ["Subtotal", "$1,980.00"],
        ["Sales Tax", "$163.35"],
        ["Balance Due", "$2,143.35"],
      ],
    )}`,
  },
  {
    id: "holdout-08-german-invoice",
    language: "de",
    type: "invoice",
    typeLabel: "Rechnung",
    note: "Comma as the decimal mark, full stop as the thousands mark.",
    fields: [
      ["invoice_number", "Rechnungsnummer", "identifier", "RE-2026-551"],
      ["invoice_date", "Rechnungsdatum", "date", "2026-11-20"],
      ["net", "Nettobetrag", "currency", 2450],
      ["vat", "MwSt.", "currency", 465.5],
      ["gross", "Gesamtbetrag", "currency", 2915.5],
    ],
    html: `<h1>Rechnung</h1><p>Rechnungsnummer: RE-2026-551<br>Rechnungsdatum: 20.11.2026</p>${sum([
      ["Nettobetrag", "2.450,00 €"],
      ["MwSt.", "465,50 €"],
      ["Gesamtbetrag", "2.915,50 €"],
    ])}`,
  },
  {
    id: "holdout-10-rent-receipt",
    language: "en",
    type: "receipt",
    typeLabel: "Rent Receipt",
    note: "The document contradicts itself: the summary and the stub disagree on the rent.",
    conflict: ["rent"],
    fields: [
      ["receipt_number", "Receipt No", "identifier", "RR-61"],
      ["receipt_date", "Date", "date", "2026-12-16"],
      ["tenant", "Received From", "text", "Nikhil Bose"],
      ["rent", "Rent Amount", "currency", 24500],
      ["deposit", "Deposit Held", "currency", 100000],
    ],
    html: `<h1>Rent Receipt</h1><p>Receipt No: RR-61<br>Date: 16 Dec 2026</p><p>Received From: Nikhil Bose</p>${sum(
      [
        ["Rent Amount", inr(24500)],
        ["Deposit Held", inr(100000)],
      ],
    )}<hr><p>Tenant copy</p><p>Rent Amount: 25,400.00</p>`,
  },
  {
    id: "holdout-11-timesheet",
    language: "en",
    type: "timesheet",
    typeLabel: "Timesheet",
    note: "Two label and value pairs on every row.",
    fields: [
      ["worker", "Worker", "text", "Lalita Fernandes"],
      ["week_ending", "Week Ending", "date", "2026-12-19"],
      ["regular_hours", "Regular Hours", "number", 40],
      ["overtime_hours", "Overtime Hours", "number", 6.5],
      ["regular_pay", "Regular Pay", "currency", 14000],
      ["overtime_pay", "Overtime Pay", "currency", 3412.5],
      ["gross_pay", "Gross Pay", "currency", 17412.5],
      ["allowance", "Allowance", "currency", null],
    ],
    html: `<h1>Weekly Timesheet</h1><p>Worker: Lalita Fernandes<br>Week Ending: 19 Dec 2026</p><table><tr><td>Regular Hours</td><td class="n">40</td><td>Regular Pay</td><td class="n">14,000.00</td></tr><tr><td>Overtime Hours</td><td class="n">6.5</td><td>Overtime Pay</td><td class="n">3,412.50</td></tr></table>${sum([["Gross Pay", inr(17412.5)]])}`,
  },
  {
    id: "holdout-13-hotel-folio",
    language: "en",
    type: "hotel_bill",
    typeLabel: "Hotel Bill",
    note: "Guest details in a tight two-column table, then charges.",
    fields: [
      ["guest", "Guest Name", "text", "Meera Nambiar"],
      ["company", "Company", "text", "Coastal Survey Partners"],
      ["room", "Room No", "identifier", "312"],
      ["check_in", "Check-in", "date", "2026-11-09"],
      ["check_out", "Check-out", "date", "2026-11-12"],
      ["room_charges", "Room Charges", "currency", 13500],
      ["food", "Food and Beverages", "currency", 2860],
      ["total", "Total Payable", "currency", 16360],
      ["laundry", "Laundry", "currency", null],
    ],
    html: `<h1>Palm Grove Residency</h1><table><tr><td>Guest Name</td><td>Meera Nambiar</td></tr><tr><td>Company</td><td>Coastal Survey Partners</td></tr><tr><td>Room No</td><td>312</td></tr><tr><td>Check-in</td><td>09 Nov 2026</td></tr><tr><td>Check-out</td><td>12 Nov 2026</td></tr></table>${sum(
      [
        ["Room Charges", inr(13500)],
        ["Food and Beverages", inr(2860)],
        ["Total Payable", inr(16360)],
      ],
    )}`,
  },
];
