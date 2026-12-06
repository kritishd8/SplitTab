const number = (value) => Number(String(value).replace(/,/g, ""));

const moneyTokens = (line) =>
  line.match(/(?:\$|€|£|Rs\.?|NPR\s*)?\s*\d{1,6}(?:[,.]\d{2})?/gi) || [];

const lastMoney = (line) => {
  const tokens = moneyTokens(line);
  return tokens.length ? number(tokens.at(-1).replace(/[^\d.,]/g, "")) : null;
};

const isSummaryLine = (line) =>
  /\b(sub\s*total|grand\s*total|total|balance|change|cash|card|visa|mastercard|thank\s*you)\b/i.test(
    line,
  );

const isReceiptMetadata = (line) =>
  /\b(food\s*court|restaurant|diner|cafe|coffee|location|address|table|guest|server|order|check|receipt|date|time|tel|phone|www\.|https?:|usa|street|st\.|avenue|ave\.|road|rd\.|blvd)\b/i.test(
    line,
  ) || /%\s*%/.test(line);

function parseItem(line) {
  if (
    isSummaryLine(line) ||
    isReceiptMetadata(line) ||
    /\b(vat|tax|service|tip|discount)\b/i.test(line)
  )
    return null;
  const prices = moneyTokens(line)
    .map((token) => number(token.replace(/[^\d.,]/g, "")))
    .filter(Number.isFinite);
  if (!prices.length) return null;

  const quantityMatch = line.match(
    /\b(\d+(?:[.,]\d+)?)\s*(?:x|×|pcs?|items?)\b/i,
  );
  const quantity = quantityMatch ? number(quantityMatch[1]) : 1;
  const name = line
    .replace(/(?:\$|€|£|Rs\.?|NPR\s*)?\s*\d{1,6}(?:[,.]\d{2})?/gi, "")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:x|×|pcs?|items?)\b/gi, "")
    .replace(/\b(?:x|×)\b/gi, "")
    .replace(/[|:_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (
    name.length < 2 ||
    (name.match(/[a-z]/gi) || []).length < 2 ||
    quantity <= 0
  )
    return null;
  const hasUnitAndTotal = prices.length >= 2 && quantity > 1;
  const lineTotal = hasUnitAndTotal ? prices.at(-1) : prices.at(-1);
  const unitPrice = hasUnitAndTotal ? prices.at(-2) : lineTotal / quantity;

  return {
    id: `scan-${Math.random().toString(36).slice(2)}`,
    name,
    quantity,
    unitPrice,
    confidence: hasUnitAndTotal || quantity === 1 ? "high" : "review",
    sourceLine: line,
  };
}

export function parseReceipt(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const items = lines
    .map(parseItem)
    .filter(Boolean)
    .filter((item) => item.unitPrice > 0);
  const vatLine = lines.find((line) => /\b(vat|tax)\b/i.test(line));
  const serviceLine = lines.find((line) =>
    /\b(service|service\s*charge|tip)\b/i.test(line),
  );
  const totalLine = [...lines]
    .reverse()
    .find((line) => /\b(grand\s*total|total|balance)\b/i.test(line));

  return {
    items,
    charges: {
      vatAmount: vatLine ? lastMoney(vatLine) : 0,
      serviceAmount: serviceLine ? lastMoney(serviceLine) : 0,
    },
    detectedTotal: totalLine ? lastMoney(totalLine) : null,
    rawText: text,
  };
}

export async function scanReceipt(file, onProgress) {
  const worker = await createWorker("eng", 1, {
    workerPath: `${ocrAssetPath}/worker.min.js`,
    corePath: `${ocrAssetPath}/tesseract-core-lstm.wasm.js`,
    langPath: ocrAssetPath,
    logger: (message) => {
      if (
        message.status === "recognizing text" &&
        typeof message.progress === "number"
      ) {
        onProgress?.(Math.round(message.progress * 100));
      }
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return { ...parseReceipt(data.text), ocrConfidence: data.confidence };
  } finally {
    await worker.terminate();
  }
}
import { createWorker } from "tesseract.js";

const ocrAssetPath = `${import.meta.env.BASE_URL}ocr`;
