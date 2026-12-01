import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import ReactCrop from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { jsPDF } from "jspdf";
import { createCroppedImage } from "./cropImage";
import { scanReceipt } from "./receiptScanner";
import "../style.css";

const key = "splittab_state";
const empty = () => ({
  step: 1,
  items: [],
  charges: {
    vatPercent: 0,
    servicePercent: 0,
    vatMode: "percent",
    serviceMode: "percent",
    showCharges: false,
  },
  people: [],
  nameMode: false,
  assignments: {},
  payer: null,
  currentAssignPerson: 0,
});
const load = () => {
  try {
    return { ...empty(), ...JSON.parse(localStorage.getItem(key) || "null") };
  } catch {
    return empty();
  }
};
const id = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
const money = (n) => (Number(n) || 0).toFixed(2);
const roundQuantity = (n) => Math.round((Number(n) || 0) * 100) / 100;
const displayQuantity = (n) =>
  roundQuantity(n)
    .toFixed(2)
    .replace(/\.?0+$/, "");
const initial = (name) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const Logo = () => (
  <svg viewBox="0 0 86 90" fill="none" className="logo-image">
    <path
      d="M0 20C0 15.286 0 12.9289 1.464 11.464C2.929 10 5.286 10 10 10h20c4.714 0 7.071 0 8.536 1.464C40 12.93 40 15.286 40 20v50c0 4.714 0 7.071-1.464 8.536C37.07 80 34.714 80 30 80H10c-4.714 0-7.071 0-8.536-1.464C0 77.07 0 74.714 0 70V20Z"
      fill="currentColor"
    />
    <path
      d="M46 10h30c4.714 0 7.071 0 8.536 1.464C86 12.929 86 15.286 86 20v50c0 4.714 0 7.071-1.464 8.536C83.07 80 80.714 80 76 80H46V10Z"
      fill="currentColor"
    />
    <path
      d="M44 1c0-.552.448-1 1-1s1 .448 1 1v88c0 .552-.448 1-1 1s-1-.448-1-1V1Z"
      fill="currentColor"
    />
  </svg>
);

function App() {
  const [s, setS] = useState(load);
  const [notice, setNotice] = useState("");
  const [canUseCamera, setCanUseCamera] = useState(false);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [installPlatform, setInstallPlatform] = useState("browser");
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [scanState, setScanState] = useState({
    status: "idle",
    progress: 0,
    result: null,
  });
  const [cropState, setCropState] = useState(null);
  const [crop, setCrop] = useState({
    unit: "%",
    x: 5,
    y: 5,
    width: 90,
    height: 90,
  });
  const [croppedArea, setCroppedArea] = useState(null);
  const scanInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const commit = (fn) =>
    setS((current) => {
      const next = fn(current);
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  const warn = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(""), 3000);
  };
  const itemSub = (item) =>
    (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
  const subtotal = useMemo(
    () => s.items.reduce((sum, item) => sum + itemSub(item), 0),
    [s.items],
  );
  const chargeAmount = (kind) => {
    if (!s.charges.showCharges) return 0;
    const value = Number(s.charges[`${kind}Percent`]) || 0;
    return s.charges[`${kind}Mode`] === "unit"
      ? value
      : (subtotal * value) / 100;
  };
  const vatAmount = chargeAmount("vat");
  const serviceAmount = chargeAmount("service");
  const chargeLabel = (kind) => {
    const value = s.charges[`${kind}Percent`];
    const name = kind === "vat" ? "VAT" : "Service";
    return s.charges[`${kind}Mode`] === "unit"
      ? `${name} (unit)`
      : `${name} (${value}%)`;
  };
  const assigned = (person, item) =>
    Number(
      (s.assignments[person] || []).find((x) => x.itemId === item)?.quantity,
    ) || 0;
  const remaining = (item) =>
    (Number(s.items.find((x) => x.id === item)?.quantity) || 0) -
    Object.values(s.assignments)
      .flat()
      .filter((x) => x.itemId === item)
      .reduce((sum, x) => sum + (Number(x.quantity) || 0), 0);
  const personSubtotal = (person) =>
    (s.assignments[person] || []).reduce(
      (sum, x) =>
        sum +
        (s.items.find((i) => i.id === x.itemId)
          ? (itemSub(s.items.find((i) => i.id === x.itemId)) /
              (Number(s.items.find((i) => i.id === x.itemId).quantity) || 1)) *
            x.quantity
          : 0),
      0,
    );
  const personCharge = (person) =>
    subtotal
      ? (personSubtotal(person) / subtotal) * (vatAmount + serviceAmount)
      : 0;
  const personTotal = (person) => personSubtotal(person) + personCharge(person);
  const fullyAssigned = s.items.every(
    (item) => Math.abs(remaining(item.id)) < 0.001,
  );
  const qty = s.items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0),
    0,
  );
  const pct = qty
    ? Math.round(
        (1 - s.items.reduce((sum, item) => sum + remaining(item.id), 0) / qty) *
          100,
      )
    : 0;
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}service-worker.js`)
        .catch(() => {});
  }, []);
  useEffect(() => {
    const mobileOrTablet =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 0 &&
        window.matchMedia("(pointer: coarse)").matches);
    setCanUseCamera(mobileOrTablet);

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone;
    if (!mobileOrTablet || isStandalone) return undefined;

    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    setInstallPlatform(isIos ? "ios" : "browser");
    setShowInstallPrompt(true);

    const onBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event);
    };
    const onAppInstalled = () => {
      setShowInstallPrompt(false);
      setDeferredInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);
  const go = (step) => {
    if (step === 4 && !fullyAssigned)
      return warn("Assign all items before viewing summary.");
    commit((x) => ({ ...x, step }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const next = () => {
    if (s.step === 1) {
      if (!s.items.length) return warn("Add at least one item first.");
      if (!s.items.every((i) => i.name.trim()))
        return warn("All items need a name.");
      return go(2);
    }
    if (s.step === 2)
      return s.people.length ? go(3) : warn("Need at least 1 person.");
    if (!fullyAssigned)
      return commit((x) => ({
        ...x,
        currentAssignPerson: (x.currentAssignPerson + 1) % x.people.length,
      }));
    go(4);
  };
  const back = () =>
    s.step === 3 && s.currentAssignPerson > 0
      ? commit((x) => ({
          ...x,
          currentAssignPerson: x.currentAssignPerson - 1,
        }))
      : go(s.step - 1);
  const assign = (personId, itemId, quantity) =>
    commit((x) => {
      const all = { ...x.assignments },
        mine = all[personId] || [],
        hit = mine.find((a) => a.itemId === itemId);
      all[personId] =
        quantity <= 0
          ? mine.filter((a) => a.itemId !== itemId)
          : hit
            ? mine.map((a) => (a.itemId === itemId ? { ...a, quantity } : a))
            : [...mine, { itemId, quantity }];
      return { ...x, assignments: all };
    });
  const splitItemEqually = (itemId) =>
    commit((x) => {
      const item = x.items.find((entry) => entry.id === itemId);
      if (!item || !x.people.length) return x;
      const total = roundQuantity(item.quantity);
      const share = Math.floor((total / x.people.length) * 100) / 100;
      const finalShare = roundQuantity(total - share * (x.people.length - 1));
      const assignments = { ...x.assignments };
      x.people.forEach((person, index) => {
        const quantity = index === x.people.length - 1 ? finalShare : share;
        const entries = assignments[person.id] || [];
        const existing = entries.find((entry) => entry.itemId === itemId);
        assignments[person.id] = existing
          ? entries.map((entry) =>
              entry.itemId === itemId ? { ...entry, quantity } : entry,
            )
          : [...entries, { itemId, quantity }];
      });
      return { ...x, assignments };
    });
  const updateItem = (itemId, patch) =>
    commit((x) => ({
      ...x,
      items: x.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      ),
    }));
  const chooseReceipt = () => scanInputRef.current?.click();
  const takeReceiptPhoto = () => cameraInputRef.current?.click();
  const installApp = async () => {
    if (!deferredInstallPrompt) {
      warn(
        "Your browser is preparing the install prompt. Try again in a moment.",
      );
      return;
    }
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === "accepted") setShowInstallPrompt(false);
    setDeferredInstallPrompt(null);
  };
  const runReceiptScan = async (file) => {
    setScanState({ status: "scanning", progress: 0, result: null });
    try {
      const result = await scanReceipt(file, (progress) =>
        setScanState((current) => ({ ...current, progress })),
      );
      if (!result.items.length) {
        setScanState({ status: "idle", progress: 0, result: null });
        warn("No line items were detected. Try a clearer, straight-on photo.");
        return;
      }
      setScanState({ status: "review", progress: 100, result });
    } catch {
      setScanState({ status: "idle", progress: 0, result: null });
      warn(
        "Receipt scan failed. Try a clearer photo or enter the items manually.",
      );
    }
  };
  const scanSelectedReceipt = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      warn("Choose a receipt photo or screenshot.");
      return;
    }
    if (cropState?.source) URL.revokeObjectURL(cropState.source);
    setCrop({ unit: "%", x: 5, y: 5, width: 90, height: 90 });
    setCroppedArea(null);
    setCropState({ source: URL.createObjectURL(file), name: file.name });
  };
  const cancelCrop = () => {
    if (cropState?.source) URL.revokeObjectURL(cropState.source);
    setCropState(null);
  };
  const confirmCrop = async () => {
    if (!cropState || !croppedArea) return;
    try {
      const file = await createCroppedImage(
        cropState.source,
        croppedArea,
        cropState.name,
      );
      URL.revokeObjectURL(cropState.source);
      setCropState(null);
      runReceiptScan(file);
    } catch {
      warn("Could not crop this image. Try a different receipt photo.");
    }
  };
  const importReceipt = () => {
    const result = scanState.result;
    if (!result) return;
    commit((current) => ({
      ...current,
      items: [
        ...current.items,
        ...result.items.map(({ confidence, sourceLine, ...item }) => item),
      ],
      charges: {
        ...current.charges,
        showCharges:
          current.charges.showCharges ||
          !!(result.charges.vatAmount || result.charges.serviceAmount),
        vatMode: result.charges.vatAmount ? "unit" : current.charges.vatMode,
        serviceMode: result.charges.serviceAmount
          ? "unit"
          : current.charges.serviceMode,
        vatPercent: result.charges.vatAmount || current.charges.vatPercent,
        servicePercent:
          result.charges.serviceAmount || current.charges.servicePercent,
      },
    }));
    setScanState({ status: "idle", progress: 0, result: null });
  };
  const removeScannedItem = (itemId) =>
    setScanState((current) =>
      current.status === "review"
        ? {
            ...current,
            result: {
              ...current.result,
              items: current.result.items.filter((item) => item.id !== itemId),
            },
          }
        : current,
    );
  const removeScannedCharge = (charge) =>
    setScanState((current) =>
      current.status === "review"
        ? {
            ...current,
            result: {
              ...current.result,
              charges: { ...current.result.charges, [charge]: 0 },
            },
          }
        : current,
    );
  const downloadReceipt = () => {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 18;
    let y = 20;
    const line = () => {
      doc.setDrawColor(220);
      doc.line(margin, y, pageWidth - margin, y);
      y += 7;
    };
    const ensureRoom = (space) => {
      if (y + space <= pageHeight - margin) return;
      doc.addPage();
      y = 20;
    };
    const text = (value, x, options = {}) =>
      doc.text(String(value), x, y, options);

    doc.setFillColor(13, 13, 13);
    doc.rect(0, 0, pageWidth, 42, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.text("SplitTab", margin, 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(185, 185, 185);
    doc.text("Bill split receipt", margin, 28);
    doc.text(new Date().toLocaleDateString(), pageWidth - margin, 28, {
      align: "right",
    });
    y = 53;

    s.people.forEach((person) => {
      const assignments = s.assignments[person.id] || [];
      const receiptRows = assignments
        .map((assignment) => ({
          assignment,
          item: s.items.find((item) => item.id === assignment.itemId),
        }))
        .filter(({ item }) => item);
      ensureRoom(28 + receiptRows.length * 8);
      doc.setTextColor(20, 20, 20);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      text(person.name, margin);
      text(money(personTotal(person.id)), pageWidth - margin, {
        align: "right",
      });
      y += 7;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(105, 105, 105);
      if (!receiptRows.length) {
        text("Nothing assigned", margin);
        y += 6;
      }
      receiptRows.forEach(({ assignment, item }) => {
        text(
          `${item.name || "Unnamed item"} × ${displayQuantity(assignment.quantity)}`,
          margin,
        );
        text(money(item.unitPrice * assignment.quantity), pageWidth - margin, {
          align: "right",
        });
        y += 6;
      });
      const personSubtotalAmount = personSubtotal(person.id);
      const personVat = subtotal
        ? (personSubtotalAmount / subtotal) * vatAmount
        : 0;
      const personService = subtotal
        ? (personSubtotalAmount / subtotal) * serviceAmount
        : 0;
      if (s.charges.vatPercent > 0 || s.charges.servicePercent > 0) {
        doc.setTextColor(105, 105, 105);
        if (s.charges.vatPercent > 0) {
          text(chargeLabel("vat"), margin);
          text(money(personVat), pageWidth - margin, { align: "right" });
          y += 5;
        }
        if (s.charges.servicePercent > 0) {
          text(chargeLabel("service"), margin);
          text(money(personService), pageWidth - margin, { align: "right" });
          y += 5;
        }
      }
      line();
    });
    ensureRoom(28);
    doc.setFillColor(13, 13, 13);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 22, 3, 3, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("GRAND TOTAL", margin + 8, y + 9);
    doc.setFontSize(18);
    doc.text(
      money(s.people.reduce((sum, person) => sum + personTotal(person.id), 0)),
      pageWidth - margin - 8,
      y + 14,
      { align: "right" },
    );
    doc.save(`splittab-receipt-${new Date().toISOString().slice(0, 10)}.pdf`);
  };
  const Nav = ({ back: canBack = true, label }) => (
    <div className="nav-footer">
      <div className="nav-footer-content">
        {canBack && (
          <button className="btn btn-secondary" onClick={back}>
            ← Back
          </button>
        )}
        {label && (
          <button className="btn btn-primary" onClick={next}>
            {label}
          </button>
        )}
      </div>
    </div>
  );
  const Heading = ({ children, step = s.step }) => (
    <>
      <div className="step-eyebrow">Step {step} of 4</div>
      <div className="step-title">{children}</div>
    </>
  );
  const Bill = () => (
    <div className="bill-summary">
      <div className="bill-summary-row">
        <span>Subtotal</span>
        <span>{money(subtotal)}</span>
      </div>
      {+s.charges.vatPercent > 0 && (
        <div className="bill-summary-row">
          <span>{chargeLabel("vat")}</span>
          <span>{money(vatAmount)}</span>
        </div>
      )}
      {+s.charges.servicePercent > 0 && (
        <div className="bill-summary-row">
          <span>{chargeLabel("service")}</span>
          <span>{money(serviceAmount)}</span>
        </div>
      )}
      <div className="bill-summary-row total">
        <span>Bill Total</span>
        <span>{money(subtotal + vatAmount + serviceAmount)}</span>
      </div>
    </div>
  );
  const Step1 = () => (
    <>
      <div className="fade-in">
        <Heading>What’s on the bill?</Heading>
        <section className="receipt-import" aria-label="Import receipt">
          <div>
            <div className="receipt-import-title">Have a receipt?</div>
            <p>
              Crop the photo to the itemized lines first—exclude the restaurant
              header, payment area, and tip guide.
            </p>
          </div>
          <div className="receipt-import-actions">
            {canUseCamera && (
              <button
                className="btn btn-primary"
                type="button"
                onClick={takeReceiptPhoto}
                disabled={scanState.status === "scanning"}
              >
                Take photo
              </button>
            )}
            <button
              className="btn btn-secondary"
              type="button"
              onClick={chooseReceipt}
              disabled={scanState.status === "scanning"}
            >
              {scanState.status === "scanning"
                ? `Scanning ${scanState.progress}%`
                : "Choose receipt"}
            </button>
          </div>
          <input
            ref={scanInputRef}
            className="receipt-file-input"
            type="file"
            accept="image/*"
            onChange={scanSelectedReceipt}
          />
          <input
            ref={cameraInputRef}
            className="receipt-file-input"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={scanSelectedReceipt}
          />
          {scanState.status === "scanning" && (
            <div
              className="scan-progress"
              aria-label={`Scanning receipt: ${scanState.progress}%`}
            >
              <span
                style={{ transform: `scaleX(${scanState.progress / 100})` }}
              />
            </div>
          )}
          {scanState.status === "review" && (
            <div className="scan-review">
              <div className="scan-review-heading">
                <span>
                  Found {scanState.result.items.length} item
                  {scanState.result.items.length === 1 ? "" : "s"}
                </span>
                <span>
                  {Math.round(scanState.result.ocrConfidence)}% text confidence
                </span>
              </div>
              <div className="scan-items">
                {scanState.result.items.map((item) => (
                  <div className="scan-item" key={item.id}>
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <span className="scan-item-total">
                      {money(item.unitPrice * item.quantity)}
                      {item.confidence === "review" && " · check"}
                    </span>
                    <button
                      className="scan-remove"
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => removeScannedItem(item.id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              {(scanState.result.charges.vatAmount > 0 ||
                scanState.result.charges.serviceAmount > 0) && (
                <div className="scan-detected-charges">
                  <div className="scan-detected-charges-title">
                    Detected charges
                  </div>
                  {scanState.result.charges.vatAmount > 0 && (
                    <div className="scan-detected-charge">
                      <span>Tax / VAT</span>
                      <span className="scan-detected-charge-amount">
                        {money(scanState.result.charges.vatAmount)}
                      </span>
                      <button
                        className="scan-remove"
                        type="button"
                        aria-label="Remove detected tax"
                        onClick={() => removeScannedCharge("vatAmount")}
                      >
                        ×
                      </button>
                    </div>
                  )}
                  {scanState.result.charges.serviceAmount > 0 && (
                    <div className="scan-detected-charge">
                      <span>Service charge</span>
                      <span className="scan-detected-charge-amount">
                        {money(scanState.result.charges.serviceAmount)}
                      </span>
                      <button
                        className="scan-remove"
                        type="button"
                        aria-label="Remove detected service charge"
                        onClick={() => removeScannedCharge("serviceAmount")}
                      >
                        ×
                      </button>
                    </div>
                  )}
                </div>
              )}
              <p className="scan-note">
                Items marked “check” had one displayed price for multiple units;
                verify them after import.
              </p>
              <div className="scan-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() =>
                    setScanState({ status: "idle", progress: 0, result: null })
                  }
                >
                  Discard
                </button>
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={importReceipt}
                  disabled={!scanState.result.items.length}
                >
                  Add to bill
                </button>
              </div>
            </div>
          )}
        </section>
        {s.items.map((item, index) => (
          <div className="item-card" key={item.id}>
            <div className="item-card-header">
              <span className="item-num">
                ITEM {String(index + 1).padStart(2, "0")}
              </span>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="item-total">{money(itemSub(item))}</span>
                <button
                  className="btn-remove"
                  onClick={() =>
                    commit((x) => ({
                      ...x,
                      items: x.items.filter((i) => i.id !== item.id),
                      assignments: Object.fromEntries(
                        Object.entries(x.assignments).map(([p, a]) => [
                          p,
                          a.filter((a) => a.itemId !== item.id),
                        ]),
                      ),
                    }))
                  }
                >
                  ✕
                </button>
              </div>
            </div>
            <div
              className="input-row"
              style={{ gridTemplateColumns: "1fr", marginBottom: 8 }}
            >
              <div>
                <label>Item name</label>
                <input
                  type="text"
                  value={item.name}
                  placeholder="e.g. Chicken Momo"
                  onChange={(e) =>
                    updateItem(item.id, { name: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="input-row cols-2">
              <div>
                <label>Qty</label>
                <input
                  type="number"
                  min=".1"
                  step=".5"
                  value={item.quantity || ""}
                  onChange={(e) => {
                    const value = +e.target.value || 0;
                    if (value < item.quantity - remaining(item.id))
                      return warn(
                        "Cannot reduce quantity — adjust assignments first.",
                      );
                    updateItem(item.id, { quantity: value });
                  }}
                />
              </div>
              <div>
                <label>Unit price</label>
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={item.unitPrice || ""}
                  onChange={(e) =>
                    updateItem(item.id, { unitPrice: +e.target.value || 0 })
                  }
                />
              </div>
            </div>
          </div>
        ))}
        <button
          className="btn btn-ghost"
          onClick={() =>
            commit((x) => ({
              ...x,
              items: [
                ...x.items,
                { id: id(), name: "", quantity: 1, unitPrice: 0 },
              ],
            }))
          }
        >
          ＋ Add item
        </button>
        <div
          className="charges-toggle"
          onClick={() =>
            commit((x) => ({
              ...x,
              charges: {
                ...x.charges,
                showCharges: !x.charges.showCharges,
              },
            }))
          }
        >
          <div
            className={`toggle-switch ${s.charges.showCharges ? "on" : ""}`}
          />
          <span>Add VAT / Service charge?</span>
        </div>
        {s.charges.showCharges && (
          <div
            className="input-row cols-2 charge-fields"
            style={{ marginTop: 10 }}
          >
            {[
              { key: "vat", label: "VAT" },
              { key: "service", label: "Service" },
            ].map(({ key: charge, label }) => (
              <div className="charge-field" key={charge}>
                <label>{label}</label>
                <div className="charge-input">
                  <input
                    aria-label={`${label} ${s.charges[`${charge}Mode`] === "unit" ? "amount" : "percentage"}`}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder={
                      s.charges[`${charge}Mode`] === "unit" ? "0.00" : "0"
                    }
                    value={s.charges[`${charge}Percent`] || ""}
                    onChange={(e) =>
                      commit((x) => ({
                        ...x,
                        charges: {
                          ...x.charges,
                          [`${charge}Percent`]: +e.target.value || 0,
                        },
                      }))
                    }
                  />
                  <select
                    aria-label={`${label} charge type`}
                    value={s.charges[`${charge}Mode`] || "percent"}
                    onChange={(e) =>
                      commit((x) => ({
                        ...x,
                        charges: {
                          ...x.charges,
                          [`${charge}Mode`]: e.target.value,
                        },
                      }))
                    }
                  >
                    <option value="percent">%</option>
                    <option value="unit">Unit</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
        {s.items.length > 0 && <Bill />}
      </div>
      <Nav back={false} label="Next: People →" />
    </>
  );
  const Step2 = () => (
    <>
      <div className="fade-in">
        <Heading>How many people are splitting?</Heading>
        <div className="people-count-row">
          <div className="count-control">
            <button
              className="count-btn"
              onClick={() => {
                if (s.people.length < 2) return;
                const person = s.people.at(-1);
                if (
                  (s.assignments[person.id] || []).length &&
                  !confirm(
                    "Removing this person clears their assignments. Continue?",
                  )
                )
                  return;
                commit((x) => ({
                  ...x,
                  people: x.people.slice(0, -1),
                  assignments: Object.fromEntries(
                    Object.entries(x.assignments).filter(
                      ([p]) => p !== person.id,
                    ),
                  ),
                }));
              }}
            >
              −
            </button>
            <span className="count-val">{s.people.length}</span>
            <button
              className="count-btn"
              onClick={() =>
                commit((x) => ({
                  ...x,
                  people: [
                    ...x.people,
                    { id: id(), name: `Person ${x.people.length + 1}` },
                  ],
                }))
              }
            >
              ＋
            </button>
          </div>
          <span className="text-muted">people</span>
        </div>
        <div
          className="charges-toggle"
          onClick={() => commit((x) => ({ ...x, nameMode: !x.nameMode }))}
        >
          <div className={`toggle-switch ${s.nameMode ? "on" : ""}`} />
          <span>Name them?</span>
        </div>
        {s.nameMode && (
          <div className="name-list">
            {s.people.map((person, index) => (
              <div className="name-item" key={person.id}>
                <div className="name-badge">{index + 1}</div>
                <input
                  type="text"
                  value={person.name}
                  placeholder={`Person ${index + 1}`}
                  onChange={(e) =>
                    commit((x) => ({
                      ...x,
                      people: x.people.map((p) =>
                        p.id === person.id ? { ...p, name: e.target.value } : p,
                      ),
                    }))
                  }
                />
              </div>
            ))}
          </div>
        )}
      </div>
      <Nav label="Next: Assign →" />
    </>
  );
  const Step3 = () => {
    const person = s.people[s.currentAssignPerson];
    return (
      <>
        <div className="fade-in">
          <Heading>Who had what?</Heading>
          <div className="assign-progress">
            <div className="progress-label">
              <span>Items assigned</span>
              <span>{pct}%</span>
            </div>
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ transform: `scaleX(${pct / 100})` }}
              />
            </div>
          </div>
          <div className="person-nav">
            {s.people.map((p, n) => (
              <button
                key={p.id}
                className={`person-pill ${n === s.currentAssignPerson ? "active" : ""} ${(s.assignments[p.id] || []).length ? "has-items" : ""}`}
                onClick={() =>
                  commit((x) => ({ ...x, currentAssignPerson: n }))
                }
              >
                {p.name}
              </button>
            ))}
          </div>
          {person && (
            <>
              <div className="person-header">
                <div className="person-avatar">{initial(person.name)}</div>
                <div className="person-info">
                  <div className="sub">What did</div>
                  <div className="name">{person.name} have?</div>
                </div>
              </div>
              {s.items.map((item) => {
                const current = assigned(person.id, item.id),
                  available = remaining(item.id) + current;
                return (
                  <div
                    className={`item-assign-card ${current ? "assigned" : ""}`}
                    key={item.id}
                  >
                    <div className="item-assign-left">
                      <div className="item-assign-name">
                        {item.name || "Unnamed item"}
                      </div>
                      <div className="item-assign-remaining">
                        {money(available)} available ·{" "}
                        <span style={{ color: "var(--text-muted)" }}>
                          @{money(item.unitPrice)} each
                        </span>
                      </div>
                    </div>
                    <div className="assignment-actions">
                      <div className="qty-control">
                        <button
                          className="qty-btn"
                          type="button"
                          disabled={!current}
                          onClick={() =>
                            assign(
                              person.id,
                              item.id,
                              roundQuantity(current - 0.5),
                            )
                          }
                        >
                          −
                        </button>
                        <input
                          key={`quantity-${person.id}-${item.id}-${current}`}
                          className="qty-input"
                          type="text"
                          inputMode="decimal"
                          defaultValue={displayQuantity(current)}
                          aria-label={`Custom quantity for ${item.name || "item"}`}
                          onFocus={(event) => event.currentTarget.select()}
                          onBlur={(event) => {
                            const next = Number(event.currentTarget.value);
                            assign(
                              person.id,
                              item.id,
                              Number.isFinite(next)
                                ? roundQuantity(
                                    Math.max(0, Math.min(next, available)),
                                  )
                                : current,
                            );
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter")
                              event.currentTarget.blur();
                          }}
                        />
                        <button
                          className="qty-btn"
                          type="button"
                          disabled={current >= available}
                          onClick={() =>
                            assign(
                              person.id,
                              item.id,
                              roundQuantity(current + 0.5),
                            )
                          }
                        >
                          ＋
                        </button>
                      </div>
                      <button
                        className="qty-split"
                        type="button"
                        title="Split equally between everyone"
                        aria-label={`Split ${item.name || "item"} equally between everyone`}
                        disabled={
                          !s.people.length || !(Number(item.quantity) || 0)
                        }
                        onClick={() => splitItemEqually(item.id)}
                      >
                        /
                      </button>
                    </div>
                  </div>
                );
              })}
              {personTotal(person.id) > 0 && (
                <div className="bill-summary" style={{ marginTop: 16 }}>
                  <div className="bill-summary-row">
                    <span>{person.name}'s subtotal</span>
                    <span>{money(personSubtotal(person.id))}</span>
                  </div>
                  <div className="bill-summary-row total">
                    <span>inc. taxes/fees</span>
                    <span>{money(personTotal(person.id))}</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <Nav
          label={
            fullyAssigned
              ? "Next: Summary →"
              : `Next: ${s.people[(s.currentAssignPerson + 1) % s.people.length]?.name} →`
          }
        />
      </>
    );
  };
  const Step4 = () => (
    <>
      <div className="fade-in" id="summaryReceipt">
        <Heading>The split.</Heading>
        {s.people.map((person) => (
          <div className="receipt" key={person.id}>
            <div className="receipt-header">
              <div className="receipt-person">
                <div className="receipt-avatar">{initial(person.name)}</div>
                <div className="receipt-name">{person.name}</div>
              </div>
              <div className="receipt-total">
                {money(personTotal(person.id))}
              </div>
            </div>
            <div className="receipt-body">
              {(s.assignments[person.id] || []).map((a) => {
                const item = s.items.find((i) => i.id === a.itemId);
                return (
                  item && (
                    <div className="receipt-line" key={a.itemId}>
                      <span className="item-name">
                        {item.name} × {displayQuantity(a.quantity)}
                      </span>
                      <span className="item-price">
                        {money(item.unitPrice * a.quantity)}
                      </span>
                    </div>
                  )
                );
              })}
            </div>
          </div>
        ))}
        <div className="grand-total">
          <div>
            <div className="grand-total-label">Grand Total</div>
            <div style={{ fontSize: ".75rem", opacity: 0.6, marginTop: 2 }}>
              Bill: {money(subtotal + vatAmount + serviceAmount)}
            </div>
          </div>
          <div className="grand-total-amount">
            {money(s.people.reduce((sum, p) => sum + personTotal(p.id), 0))}
          </div>
        </div>
        <div className="payer-section">
          <div
            className="charges-toggle"
            onClick={() =>
              commit((x) => ({
                ...x,
                payer: x.payer === null ? x.people[0]?.id : null,
              }))
            }
          >
            <div className={`toggle-switch ${s.payer !== null ? "on" : ""}`} />
            <span>Who paid the bill?</span>
          </div>
          {s.payer !== null && (
            <>
              <select
                value={s.payer}
                onChange={(e) =>
                  commit((x) => ({ ...x, payer: e.target.value }))
                }
              >
                {s.people.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <div className="settlement">
                <div className="settlement-title">Settlement</div>
                {s.people
                  .filter((p) => p.id !== s.payer)
                  .map((p) => (
                    <div className="settlement-row" key={p.id}>
                      <strong>{p.name}</strong> owes{" "}
                      <strong>
                        {s.people.find((x) => x.id === s.payer)?.name}
                      </strong>{" "}
                      → <strong>{money(personTotal(p.id))}</strong>
                    </div>
                  ))}
              </div>
            </>
          )}
        </div>
        <div className="copy-row">
          <button
            className="btn btn-secondary"
            style={{ flex: 1 }}
            onClick={async () => {
              await navigator.clipboard.writeText(
                s.people
                  .map((p) => `${p.name}: ${money(personTotal(p.id))}`)
                  .join("\n"),
              );
              warn("Copied!");
            }}
          >
            📋 Copy Summary
          </button>
          <button
            className="btn btn-secondary"
            style={{ flex: 1 }}
            onClick={downloadReceipt}
          >
            Download PDF receipt
          </button>
          <div className="copy-divider" />
        </div>
        <div className="reset-section">
          <button
            className="btn btn-danger"
            onClick={() => {
              if (
                confirm(
                  "Start a fresh split? All current data will be cleared.",
                )
              ) {
                localStorage.removeItem(key);
                setS(empty());
              }
            }}
          >
            Start over
          </button>
        </div>
      </div>
      <Nav />
    </>
  );
  return (
    <div id="app">
      <header className="app-header">
        <div className="logo">
          <Logo />
          <span>SplitTab</span>
        </div>
        <div className="step-dots">
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              className={`step-dot ${n === s.step ? "active" : n < s.step ? "done" : ""}`}
              onClick={() => n <= s.step + 1 && go(n)}
            />
          ))}
        </div>
      </header>
      <main id="main">
        {notice && <div className="warn-banner">{notice}</div>}
        {s.step === 1
          ? Step1()
          : s.step === 2
            ? Step2()
            : s.step === 3
              ? Step3()
              : Step4()}
      </main>
      {showInstallPrompt && (
        <aside
          className="pwa-install-prompt"
          role="dialog"
          aria-label="Install SplitTab"
        >
          <div className="pwa-prompt-content">
            <div className="pwa-prompt-icon" aria-hidden="true">
              <Logo />
            </div>
            <div className="pwa-prompt-text">
              <h3>Keep SplitTab handy</h3>
              <p>
                {installPlatform === "ios"
                  ? "Use Safari’s Share menu, then Add to Home Screen. Your saved bill splits work offline."
                  : "Install once for quick access and offline bill splitting. Scan a receipt once online to prepare OCR for offline use."}
              </p>
            </div>
            <div className="pwa-prompt-actions">
              <button
                className="pwa-install-button"
                type="button"
                onClick={
                  installPlatform === "ios"
                    ? () => setShowInstallPrompt(false)
                    : installApp
                }
              >
                {installPlatform === "ios" ? "Got it" : "Install app"}
              </button>
              <button
                className="pwa-dismiss-button"
                type="button"
                onClick={() => setShowInstallPrompt(false)}
              >
                Not now
              </button>
            </div>
          </div>
        </aside>
      )}
      {cropState && (
        <div
          className="crop-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="crop-title"
        >
          <section className="crop-dialog">
            <div className="crop-dialog-header">
              <h2 id="crop-title">Crop receipt</h2>
              <p>
                Frame only the itemized charges. Leave out the venue header,
                payment details, and tip guide.
              </p>
            </div>
            <div className="crop-canvas">
              <ReactCrop
                crop={crop}
                onChange={(_, percentCrop) => setCrop(percentCrop)}
                onComplete={(_, percentCrop) => setCroppedArea(percentCrop)}
              >
                <img
                  src={cropState.source}
                  alt="Receipt to crop"
                  style={{
                    width: "auto",
                    height: "auto",
                    maxWidth: "100%",
                    maxHeight: "min(50dvh, 440px)",
                    objectFit: "contain",
                  }}
                />
              </ReactCrop>
            </div>
            <div className="crop-actions">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={cancelCrop}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={confirmCrop}
                disabled={!croppedArea}
              >
                Use crop & scan
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
