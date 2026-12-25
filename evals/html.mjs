export const inr = (value) =>
  value.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

const cell = (value) => {
  if (typeof value !== "number") return `<td>${value}</td>`;
  return `<td class="n">${Number.isInteger(value) && value < 100 ? String(value) : inr(value)}</td>`;
};

export const itemsTable = (headers, rows) =>
  `<table><thead><tr>${headers
    .map((header, index) => `<th${index === 0 ? "" : ' class="n"'}>${header}</th>`)
    .join("")}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map(cell).join("")}</tr>`)
    .join("")}</tbody></table>`;

export const sum = (entries) =>
  `<div class="sum">${entries
    .map(([label, value]) => `<div><span>${label}</span><span>${value}</span></div>`)
    .join("")}</div>`;

export const cards = (entries) =>
  `<div class="cards">${entries.map(([label, value]) => `<div><b>${label}</b>${value}</div>`).join("")}</div>`;
