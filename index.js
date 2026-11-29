const storageKey = "kakeibo.entries";
const maxEntries = 5_000;
const maxStoredLength = 1_000_000;
const maxItemLength = 100;

const entrySchema = {
  date: {
    isValid: isValidDate,
    message: "日付は西暦4桁の実在する日付で入力してください。",
  },
  item: {
    isValid: (value) => typeof value === "string" &&
      value.length <= maxItemLength * 2 &&
      [...value].length <= maxItemLength &&
      value.trim() !== "",
    message: `品目を${maxItemLength}文字以内で入力してください。`,
  },
  type: {
    isValid: (value) => value === "income" || value === "expense",
    message: "区分は収入または支出を選択してください。",
  },
  amount: {
    isValid: (value) => Number.isSafeInteger(value) && value > 0,
    message: "金額は1円以上の整数で、9,007,199,254,740,991円以下で入力してください。",
  },
};
const entryFields = Object.keys(entrySchema);

const form = document.getElementById("entry-form");
const dateInput = document.getElementById("date");
const itemInput = document.getElementById("item");
const typeInput = document.getElementById("type");
const amountInput = document.getElementById("amount");
const addButton = form.querySelector('button[type="submit"]');
const entryError = document.getElementById("entry-error");
const entriesBody = document.getElementById("entries");
const totalAmount = document.getElementById("total-amount");
const formatAmount = new Intl.NumberFormat("ja-JP");

class EntryDataError extends Error {}

function isValidDate(value) {
  if (typeof value !== "string" || value.length !== 10 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function checkEntryCount(entries) {
  if (entries.length > maxEntries) {
    throw new EntryDataError(`明細件数が上限（${formatAmount.format(maxEntries)}件）を超えています。`);
  }
}

function checkStoredLength(text) {
  if (text.length > maxStoredLength) {
    throw new EntryDataError("明細の保存文字列が長さの上限を超えています。");
  }
}

function saveEntries(entries) {
  checkEntryCount(entries);
  const storedEntries = JSON.stringify(entries);
  checkStoredLength(storedEntries);
  localStorage.setItem(storageKey, storedEntries);
}

function validateStoredEntry(entry, index) {
  const validShape = entry !== null && typeof entry === "object" && !Array.isArray(entry) &&
    Object.keys(entry).length === entryFields.length;
  const validFields = validShape && entryFields.every((field) =>
    Object.hasOwn(entry, field) && entrySchema[field].isValid(entry[field]));
  if (!validFields) {
    throw new EntryDataError(`${index + 1}件目の明細の形式が正しくありません。`);
  }

  const { date, item, type, amount } = entry;
  return { date, item, type, amount };
}

function loadEntries() {
  const storedEntries = localStorage.getItem(storageKey);
  if (storedEntries === null) {
    return [];
  }

  checkStoredLength(storedEntries);
  const parsedEntries = JSON.parse(storedEntries);
  if (!Array.isArray(parsedEntries)) {
    throw new EntryDataError("保存した明細が配列ではありません。");
  }
  checkEntryCount(parsedEntries);
  return parsedEntries.map(validateStoredEntry);
}

function withEntriesLock(operation) {
  // 複数のタブで明細を追加するときも、読み込みと保存を続けて行う。
  if (navigator.locks) {
    return navigator.locks.request(storageKey, operation);
  }
  return operation();
}

function renderEntries(entries) {
  const rows = document.createDocumentFragment();
  let total = 0n;

  for (const entry of entries) {
    const row = rows.appendChild(document.createElement("tr"));
    const isIncome = entry.type === "income";

    row.insertCell().textContent = entry.date;
    row.insertCell().textContent = entry.item;
    row.insertCell().textContent = isIncome ? "収入" : "支出";
    row.insertCell().textContent = formatAmount.format(entry.amount);

    const amount = BigInt(entry.amount);
    total += isIncome ? amount : -amount;
  }

  if (entries.length === 0) {
    const row = rows.appendChild(document.createElement("tr"));
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.textContent = "登録された明細はありません。";
  }

  entriesBody.replaceChildren(rows);
  totalAmount.textContent = `${formatAmount.format(total)}円`;
}

async function addEntry(event) {
  event.preventDefault();
  if (addButton.disabled) {
    return;
  }
  entryError.textContent = "";

  const entry = {
    date: dateInput.value,
    item: itemInput.value.trim(),
    type: typeInput.value,
    amount: amountInput.valueAsNumber,
  };
  for (const field of entryFields) {
    const rule = entrySchema[field];
    if (!rule.isValid(entry[field])) {
      entryError.textContent = rule.message;
      document.getElementById(field).focus();
      return;
    }
  }
  addButton.disabled = true;

  let entries;
  try {
    entries = await withEntriesLock(() => {
      const updatedEntries = [...loadEntries(), entry];
      saveEntries(updatedEntries);
      return updatedEntries;
    });
  } catch (error) {
    entryError.textContent = error instanceof EntryDataError
      ? `${error.message} 入力内容は残っています。`
      : "明細を保存できませんでした。入力内容は残っています。";
    return;
  } finally {
    addButton.disabled = false;
  }

  renderEntries(entries);
  form.reset();
}

async function initialize() {
  try {
    const entries = await withEntriesLock(loadEntries);
    renderEntries(entries);
  } catch (error) {
    entryError.textContent = error instanceof EntryDataError
      ? `明細を読み込めませんでした。${error.message}`
      : "明細を読み込めませんでした。ブラウザーの保存設定や保存済みデータを確認してください。";
  } finally {
    addButton.disabled = false;
  }
}

form.addEventListener("submit", addEntry);
initialize();
