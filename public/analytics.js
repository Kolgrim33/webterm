// Firebase / Google Analytics, loaded ONLY after the visitor consents.
// Only the command NAME (first word) is sent, never arguments or file contents.
import { firebaseConfig } from "./firebase-config.js";

const KEY = "webterm-analytics-consent";
let analytics = null;
let logEvent = null;
let setEnabled = null;

export function getConsent() {
  try { return localStorage.getItem(KEY); } catch { return null; } // "granted" | "denied" | null
}

function store(value) {
  try { localStorage.setItem(KEY, value); } catch { /* storage blocked: choice lasts this session only */ }
}

export async function initAnalytics() {
  if (analytics || !firebaseConfig.measurementId) return;
  try {
    const { initializeApp } = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js");
    const mod = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-analytics.js");
    analytics = mod.getAnalytics(initializeApp(firebaseConfig));
    logEvent = mod.logEvent;
    setEnabled = mod.setAnalyticsCollectionEnabled;
  } catch (err) {
    console.warn("Analytics unavailable:", err);
  }
}

export async function setConsent(granted) {
  store(granted ? "granted" : "denied");
  if (granted) await initAnalytics();
  else if (analytics && setEnabled) setEnabled(analytics, false); // stop collecting now
}

const KNOWN = new Set(["help","pwd","whoami","env","ls","cd","cat","mkdir","touch","rm","tree","neofetch","fastfetch","clear","history","echo"]);

export function trackCommand(line) {
  if (!analytics || !logEvent || getConsent() !== "granted") return;
  const name = line.trim().split(/\s+/)[0].toLowerCase();
  logEvent(analytics, "command_run", { command: KNOWN.has(name) ? name : "unknown" });
}

// Resume automatically for returning visitors who already agreed.
if (getConsent() === "granted") initAnalytics();
