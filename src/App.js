import React, { useState, useEffect, useMemo, useCallback } from "react";

/* ============================================================================
   MaintainIQ — AI-Powered QR Maintenance & Asset History Platform
   Single-file React (CRA-ready) implementation.

   Scope implemented (Track C+ style, React instead of vanilla JS, with a real
   GenAI call for the mandatory AI Issue Triage feature):
     - Asset registration, list, search/filter, unique code enforcement
     - QR code generation (via QR Server API) + downloadable label + bulk sheet
     - Public, safe asset page (simulated "scan" view)
     - Issue reporting with AI Issue Triage (Claude API call, JSON output,
       human review/edit before save, graceful fallback on failure)
     - Assignment + controlled issue/asset status workflow with business rules
     - Maintenance records (notes, parts, cost, dates) + AI maintenance summary
     - Permanent, append-only asset history timeline
     - Dashboard with operational summary cards + recent activity
     - localStorage persistence + Reset Demo Data

   NOTE ON THE AI CALL: this file calls the Anthropic Messages API directly
   from the browser (as supported inside Claude.ai Artifacts, which proxy the
   request so no API key is needed client-side). If you drop this file into a
   plain CRA project running outside that environment, the fetch to
   api.anthropic.com will fail — the app detects that and automatically falls
   back to a local rule-based triage so the workflow never breaks.
   ========================================================================= */

/* ---------------------------------- Data ---------------------------------- */

const ASSET_STATUSES = [
  "Operational",
  "Issue Reported",
  "Under Inspection",
  "Under Maintenance",
  "Out of Service",
  "Retired",
];

const ISSUE_STATUSES = [
  "Reported",
  "Assigned",
  "Inspection Started",
  "Maintenance In Progress",
  "Waiting for Parts",
  "Resolved",
  "Closed",
  "Reopened",
];

const PRIORITIES = ["Low", "Medium", "High", "Critical"];
const CATEGORIES = [
  "Electrical",
  "HVAC",
  "IT Equipment",
  "Plumbing",
  "Furniture",
  "Safety Equipment",
  "Audio/Visual",
  "Machinery",
  "General",
];
const CONDITIONS = ["Good", "Fair", "Poor"];
const TECHNICIANS = ["Ali Raza", "Sara Khan", "Bilal Ahmed"];
const ORG_NAME = "Riverside Campus Facilities";

const STORAGE_KEY = "maintainiq_data_v1";

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36).slice(-5)}${Math.random()
    .toString(36)
    .slice(2, 5)}`.toUpperCase();
}
function pad(n, len) {
  return String(n).padStart(len, "0");
}
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
function fmtDate(d) {
  if (!d) return "—";
  const dt = new Date(d);
  if (isNaN(dt)) return d;
  return dt.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
function fmtDateTime(d) {
  const dt = new Date(d);
  if (isNaN(dt)) return d;
  return dt.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
function addDays(dateStr, days) {
  const dt = new Date(dateStr);
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function seedData() {
  const now = new Date();
  const iso = (offsetDays) => addDays(now.toISOString().slice(0, 10), offsetDays);

  const assets = [
    {
      id: uid("A"),
      code: "AST-0001",
      name: "Classroom Projector 01",
      category: "Audio/Visual",
      location: "Block A · Room 104",
      condition: "Fair",
      status: "Operational",
      description: "Ceiling-mounted HD projector, HDMI + VGA input.",
      lastServiceDate: iso(-40),
      nextServiceDate: iso(50),
      assignedTechnician: "Ali Raza",
      createdAt: iso(-120),
    },
    {
      id: uid("A"),
      code: "AST-0002",
      name: "Server Room AC Unit",
      category: "HVAC",
      location: "Block B · Server Room",
      condition: "Poor",
      status: "Issue Reported",
      description: "Split unit cooling the primary server rack.",
      lastServiceDate: iso(-90),
      nextServiceDate: iso(5),
      assignedTechnician: "Sara Khan",
      createdAt: iso(-200),
    },
    {
      id: uid("A"),
      code: "AST-0003",
      name: "Main Entrance Fire Extinguisher",
      category: "Safety Equipment",
      location: "Block A · Main Lobby",
      condition: "Good",
      status: "Operational",
      description: "ABC dry chemical, 6kg, wall-mounted.",
      lastServiceDate: iso(-30),
      nextServiceDate: iso(150),
      assignedTechnician: "Bilal Ahmed",
      createdAt: iso(-300),
    },
    {
      id: uid("A"),
      code: "AST-0004",
      name: "Library Water Cooler",
      category: "Plumbing",
      location: "Block C · Library",
      condition: "Fair",
      status: "Operational",
      description: "Hot & cold dispensing unit with filter cartridge.",
      lastServiceDate: iso(-60),
      nextServiceDate: iso(30),
      assignedTechnician: "Sara Khan",
      createdAt: iso(-150),
    },
    {
      id: uid("A"),
      code: "AST-0005",
      name: "Workshop Drill Press",
      category: "Machinery",
      location: "Block D · Workshop 2",
      condition: "Poor",
      status: "Out of Service",
      description: "Bench-mounted drill press, 13mm chuck.",
      lastServiceDate: iso(-200),
      nextServiceDate: iso(-10),
      assignedTechnician: "Bilal Ahmed",
      createdAt: iso(-400),
    },
    {
      id: uid("A"),
      code: "AST-0006",
      name: "Reception Desktop PC",
      category: "IT Equipment",
      location: "Block A · Reception",
      condition: "Good",
      status: "Operational",
      description: "Front-desk workstation running visitor management.",
      lastServiceDate: iso(-20),
      nextServiceDate: iso(70),
      assignedTechnician: "Ali Raza",
      createdAt: iso(-80),
    },
  ];

  const issues = [
    {
      id: uid("I"),
      issueNumber: "ISS-1001",
      assetId: assets[1].id,
      title: "AC leaking water near server rack",
      description:
        "The AC is leaking water, making unusual noise, and cooling is weak.",
      category: "HVAC",
      priority: "High",
      status: "Assigned",
      reporterName: "Front Desk Staff",
      reporterContact: "reception@campus.edu",
      evidenceName: null,
      assignedTo: "Sara Khan",
      createdAt: iso(-2),
      aiSuggestion: {
        title: "Water leakage and reduced cooling",
        category: "HVAC",
        priority: "High",
        possibleCauses: ["Blocked drain pipe", "Dirty filter", "Frozen coil"],
        initialChecks: [
          "Turn off the unit if water is near electrical wiring",
          "Inspect drainage",
          "Check filter condition",
        ],
        recurringWarning: null,
      },
      aiEdited: false,
      maintenanceNotes: [],
      resolvedAt: null,
      closedAt: null,
    },
  ];

  const history = [
    {
      id: uid("H"),
      assetId: assets[1].id,
      issueId: issues[0].id,
      date: iso(-2),
      actor: "Front Desk Staff",
      action: "Issue reported: Water leakage and reduced cooling",
    },
    {
      id: uid("H"),
      assetId: assets[1].id,
      issueId: issues[0].id,
      date: iso(-1),
      actor: "Admin",
      action: "Issue assigned to Sara Khan",
    },
  ];

  assets.forEach((a) => {
    history.push({
      id: uid("H"),
      assetId: a.id,
      issueId: null,
      date: a.createdAt,
      actor: "Admin",
      action: `Asset registered: ${a.name} (${a.code})`,
    });
  });

  return { assets, issues, history };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    /* ignore corrupt storage */
  }
  return seedData();
}

/* ------------------------------ AI Triage ---------------------------------- */

const AI_SYSTEM_PROMPT = `You are the AI Issue Triage engine inside MaintainIQ, a maintenance-management product.
Convert a natural-language maintenance complaint into structured triage data.
Rules:
- Respond with ONLY a raw JSON object, no markdown fences, no preamble.
- JSON shape: {"title": string, "category": one of ${JSON.stringify(
  CATEGORIES
)}, "priority": one of ${JSON.stringify(
  PRIORITIES
)}, "possibleCauses": string[3], "initialChecks": string[3], "recurringWarning": string|null}
- "title" is a short professional issue title (max 8 words).
- "initialChecks" must be SAFE, non-technical checks only. Never give instructions involving opening electrical panels, working on live wiring, gas lines, or any action that requires a qualified technician. Instead, for anything electrical, mechanical, fire, or safety related, include a check that explicitly recommends stopping use and calling a qualified technician.
- "recurringWarning" should be null unless the complaint text itself mentions this has happened before/repeatedly — in that case, a one-sentence warning.
- Never include commentary outside the JSON object.`;

async function callClaude(userText) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system: AI_SYSTEM_PROMPT,
      messages: [{ role: "user", content: userText }],
    }),
  });
  if (!response.ok) throw new Error(`AI request failed (${response.status})`);
  const data = await response.json();
  const textBlock = (data.content || []).find((b) => b.type === "text");
  if (!textBlock) throw new Error("AI returned no text content");
  const cleaned = textBlock.text.replace(/```json|```/g, "").trim();
  const parsed = JSON.parse(cleaned);
  if (!parsed.title || !parsed.category || !parsed.priority) {
    throw new Error("AI response missing required fields");
  }
  return parsed;
}

function ruleBasedTriage(complaint) {
  const text = complaint.toLowerCase();
  let category = "General";
  let priority = "Medium";
  const causes = [];
  const checks = [
    "Stop using the asset if you feel unsafe continuing",
    "Note down when the problem started and how often it happens",
    "Contact a qualified technician for a full inspection",
  ];

  if (/leak|water|drip|flood/.test(text)) {
    category = "Plumbing";
    causes.push("Blocked or damaged drainage", "Worn seal or gasket", "Condensation build-up");
  } else if (/spark|shock|wiring|electric|short circuit|power/.test(text)) {
    category = "Electrical";
    priority = "High";
    causes.push("Damaged wiring or connector", "Overloaded circuit", "Faulty component");
  } else if (/hdmi|display|flicker|screen|monitor|projector|laptop|computer|pc/.test(text)) {
    category = "IT Equipment";
    causes.push("Loose or damaged cable", "Outdated driver or firmware", "Failing internal component");
  } else if (/cold|hot|cooling|ac |a\/c|air condition|hvac|noise/.test(text)) {
    category = "HVAC";
    causes.push("Blocked filter", "Refrigerant issue", "Fan or compressor fault");
  } else if (/fire|smoke|extinguisher|alarm|hazard|unsafe/.test(text)) {
    category = "Safety Equipment";
    priority = "Critical";
    causes.push("Expired or discharged unit", "Damaged safety mechanism", "Missing inspection tag");
  } else if (/crack|broken|noise|vibration|jam/.test(text)) {
    category = "Machinery";
    causes.push("Worn mechanical part", "Misalignment", "Lack of lubrication");
  } else {
    causes.push("General wear and tear", "Improper use", "Needs professional inspection");
  }

  if (/urgent|immediately|danger|unsafe|smoke|spark|fire/.test(text)) priority = "Critical";
  else if (priority === "Medium" && /not working|stopped|broken|fail/.test(text)) priority = "High";

  return {
    title: complaint.length > 60 ? complaint.slice(0, 57) + "…" : complaint,
    category,
    priority,
    possibleCauses: causes,
    initialChecks: checks,
    recurringWarning: /again|repeatedly|keeps happening|every (week|month|time)/.test(text)
      ? "The reporter indicates this issue has happened before — check asset history for a pattern."
      : null,
    _fallback: true,
  };
}

async function runAITriage(complaint, asset) {
  const context = `Asset: ${asset.name} (${asset.category}), condition: ${asset.condition}, location: ${asset.location}.
Reported complaint: "${complaint}"`;
  try {
    const result = await callClaude(context);
    return { ...result, _fallback: false };
  } catch (err) {
    return ruleBasedTriage(complaint);
  }
}

async function generateMaintenanceSummary(issue, asset) {
  const notesText = issue.maintenanceNotes
    .map(
      (n, i) =>
        `${i + 1}. ${n.date} — ${n.technician}: ${n.note}${
          n.parts ? ` | Parts: ${n.parts}` : ""
        }${n.cost ? ` | Cost: ${n.cost}` : ""}`
    )
    .join("\n");
  const prompt = `Write a short, professional maintenance completion summary (3-5 sentences, plain text, no markdown) for a facilities report.
Asset: ${asset.name} (${asset.category}) at ${asset.location}.
Issue: ${issue.title} — ${issue.description}
Technician notes:
${notesText || "No detailed notes recorded."}
Do not include unsafe technical instructions. Write it as a finished report entry.`;
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 400,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!response.ok) throw new Error("failed");
    const data = await response.json();
    const textBlock = (data.content || []).find((b) => b.type === "text");
    if (!textBlock) throw new Error("no text");
    return textBlock.text.trim();
  } catch (err) {
    return `Maintenance summary: ${issue.title} was resolved on ${asset.name} (${asset.location}). ${
      issue.maintenanceNotes.length
    } maintenance note(s) were recorded, and the asset was returned to service. Please review the technician notes below for full detail.`;
  }
}

/* --------------------------------- Icons ----------------------------------- */
/* Small inline icon set (no external icon deps required for CRA portability) */
const Icon = {
  Wrench: (p) => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" {...p}>
      <path d="M14.7 6.3a4 4 0 1 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2-2 2.6-2.6z" />
    </svg>
  ),
  QR: (p) => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" {...p}>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <path d="M14 14h3v3h-3zM20 14v.01M14 20h3M20 17v3" />
    </svg>
  ),
  Search: (p) => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" {...p}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </svg>
  ),
  Plus: (p) => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" {...p}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  Back: (p) => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" {...p}>
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  ),
  Sparkle: (p) => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" {...p}>
      <path d="M12 3l1.7 4.9L19 9.5l-5.3 1.6L12 16l-1.7-4.9L5 9.5l5.3-1.6z" />
    </svg>
  ),
  Clock: (p) => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </svg>
  ),
};

/* --------------------------------- Badges ----------------------------------- */

function StatusBadge({ status, kind }) {
  const map = {
    Operational: "ok",
    Resolved: "ok",
    Closed: "muted",
    "Issue Reported": "warn",
    Reported: "warn",
    Assigned: "warn",
    "Under Inspection": "info",
    "Inspection Started": "info",
    "Under Maintenance": "info",
    "Maintenance In Progress": "info",
    "Waiting for Parts": "info",
    "Out of Service": "danger",
    Retired: "muted",
    Reopened: "danger",
  };
  const tone = map[status] || "muted";
  return <span className={`badge badge-${tone}`}>{status}</span>;
}

function PriorityBadge({ priority }) {
  const tone = { Low: "muted", Medium: "warn", High: "danger", Critical: "critical" }[priority] || "muted";
  return <span className={`badge badge-${tone}`}>{priority === "Critical" ? "⚠ Critical" : priority}</span>;
}

/* ---------------------------------- QR -------------------------------------- */

function publicUrlFor(code) {
  return `${window.location.origin}${window.location.pathname}#/asset/${code}`;
}
function qrImgSrc(data, size = 200) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(
    data
  )}`;
}

function AssetTag({ asset, compact }) {
  const url = publicUrlFor(asset.code);
  return (
    <div className={`asset-tag ${compact ? "compact" : ""}`}>
      <div className="asset-tag-hole" />
      <div className="asset-tag-body">
        <div className="asset-tag-org">{ORG_NAME}</div>
        <div className="asset-tag-name">{asset.name}</div>
        <div className="asset-tag-meta">{asset.location}</div>
        <div className="asset-tag-code">{asset.code}</div>
        <div className="asset-tag-instruction">Scan to view status &amp; report an issue</div>
      </div>
      <img className="asset-tag-qr" src={qrImgSrc(url, compact ? 90 : 130)} alt={`QR code for ${asset.code}`} />
    </div>
  );
}

/* ------------------------------- App shell ---------------------------------- */

export default function App() {
  const [data, setData] = useState(loadData);
  const [role, setRole] = useState("admin"); // admin | technician | reporter | supervisor
  const [activeTechnician, setActiveTechnician] = useState(TECHNICIANS[0]);
  const [view, setView] = useState("dashboard");
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [selectedIssueId, setSelectedIssueId] = useState(null);
  const [toast, setToast] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      /* storage full or unavailable — ignore in demo */
    }
  }, [data]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const notify = useCallback((msg, tone = "ok") => setToast({ msg, tone }), []);

  const addHistory = useCallback((assetId, issueId, actor, action) => {
    setData((d) => ({
      ...d,
      history: [
        { id: uid("H"), assetId, issueId, date: new Date().toISOString(), actor, action },
        ...d.history,
      ],
    }));
  }, []);

  const currentActor =
    role === "admin" ? "Admin" : role === "supervisor" ? "Supervisor" : role === "technician" ? activeTechnician : "Reporter";

  /* ------------------------------- Asset ops -------------------------------- */

  const nextAssetCode = useMemo(() => {
    const nums = data.assets
      .map((a) => parseInt(a.code.replace(/\D/g, ""), 10))
      .filter((n) => !isNaN(n));
    const max = nums.length ? Math.max(...nums) : 0;
    return `AST-${pad(max + 1, 4)}`;
  }, [data.assets]);

  function createAsset(form) {
    const codeExists = data.assets.some(
      (a) => a.code.trim().toLowerCase() === form.code.trim().toLowerCase()
    );
    if (codeExists) {
      notify(`Asset code "${form.code}" already exists. Choose a unique code.`, "danger");
      return false;
    }
    const asset = {
      id: uid("A"),
      code: form.code.trim() || nextAssetCode,
      name: form.name.trim(),
      category: form.category,
      location: form.location.trim(),
      condition: form.condition,
      status: "Operational",
      description: form.description.trim(),
      lastServiceDate: form.lastServiceDate || todayISO(),
      nextServiceDate: form.nextServiceDate || addDays(todayISO(), 90),
      assignedTechnician: form.assignedTechnician || TECHNICIANS[0],
      createdAt: new Date().toISOString(),
    };
    setData((d) => ({ ...d, assets: [asset, ...d.assets] }));
    addHistory(asset.id, null, currentActor, `Asset registered: ${asset.name} (${asset.code})`);
    notify(`Asset ${asset.code} registered.`);
    setView("asset-detail");
    setSelectedAssetId(asset.id);
    return true;
  }

  function updateAssetStatus(assetId, status, actor = currentActor, reason) {
    setData((d) => ({
      ...d,
      assets: d.assets.map((a) => (a.id === assetId ? { ...a, status } : a)),
    }));
    addHistory(assetId, null, actor, reason || `Asset status changed to ${status}`);
  }

  function retireAsset(assetId) {
    updateAssetStatus(assetId, "Retired", currentActor, "Asset retired");
    notify("Asset retired.");
  }

  /* ------------------------------- Issue ops -------------------------------- */

  const nextIssueNumber = useMemo(() => {
    const nums = data.issues
      .map((i) => parseInt(i.issueNumber.replace(/\D/g, ""), 10))
      .filter((n) => !isNaN(n));
    const max = nums.length ? Math.max(...nums) : 1000;
    return `ISS-${max + 1}`;
  }, [data.issues]);

  function submitIssue(assetId, form, aiSuggestion, aiEdited) {
    const issue = {
      id: uid("I"),
      issueNumber: nextIssueNumber,
      assetId,
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      priority: form.priority,
      status: "Reported",
      reporterName: form.reporterName.trim() || "Anonymous Reporter",
      reporterContact: form.reporterContact.trim(),
      evidenceName: form.evidenceName || null,
      assignedTo: null,
      createdAt: new Date().toISOString(),
      aiSuggestion: aiSuggestion || null,
      aiEdited: !!aiEdited,
      maintenanceNotes: [],
      resolvedAt: null,
      closedAt: null,
    };
    setData((d) => ({ ...d, issues: [issue, ...d.issues] }));
    const asset = data.assets.find((a) => a.id === assetId);
    if (asset && asset.status === "Operational") {
      updateAssetStatus(assetId, "Issue Reported", issue.reporterName, `Issue ${issue.issueNumber} reported: ${issue.title}`);
    } else {
      addHistory(assetId, issue.id, issue.reporterName, `Issue ${issue.issueNumber} reported: ${issue.title}`);
    }
    notify(`Issue ${issue.issueNumber} submitted.`);
    return issue;
  }

  function assignIssue(issueId, technician) {
    setData((d) => ({
      ...d,
      issues: d.issues.map((i) => (i.id === issueId ? { ...i, assignedTo: technician, status: "Assigned" } : i)),
    }));
    const issue = data.issues.find((i) => i.id === issueId);
    addHistory(issue.assetId, issueId, currentActor, `Issue ${issue.issueNumber} assigned to ${technician}`);
    notify(`Assigned to ${technician}.`);
  }

  function canTechnicianAct(issue) {
    if (role !== "technician") return true;
    return issue.assignedTo === activeTechnician;
  }

  function transitionIssue(issueId, newStatus, extra = {}) {
    const issue = data.issues.find((i) => i.id === issueId);
    if (!issue) return;
    if (!canTechnicianAct(issue)) {
      notify("You can only update issues assigned to you.", "danger");
      return;
    }
    if (issue.status === "Closed" && newStatus !== "Reopened") {
      notify("Closed issues cannot be edited until reopened.", "danger");
      return;
    }
    if (newStatus === "Resolved" && issue.maintenanceNotes.length === 0) {
      notify("Add a maintenance note before resolving this issue.", "danger");
      return;
    }

    const assetStatusMap = {
      Assigned: "Issue Reported",
      "Inspection Started": "Under Inspection",
      "Maintenance In Progress": "Under Maintenance",
      "Waiting for Parts": "Under Maintenance",
      Resolved: "Operational",
      Reopened: "Issue Reported",
    };

    setData((d) => ({
      ...d,
      issues: d.issues.map((i) =>
        i.id === issueId
          ? {
              ...i,
              status: newStatus,
              resolvedAt: newStatus === "Resolved" ? new Date().toISOString() : i.resolvedAt,
              closedAt: newStatus === "Closed" ? new Date().toISOString() : i.closedAt,
            }
          : i
      ),
    }));

    const label = {
      "Inspection Started": "Technician started inspection",
      "Maintenance In Progress": "Repair work started",
      "Waiting for Parts": "Marked as waiting for parts",
      Resolved: "Issue resolved",
      Closed: "Issue closed",
      Reopened: "Issue reopened",
    }[newStatus] || `Status changed to ${newStatus}`;

    addHistory(issue.assetId, issueId, currentActor, `Issue ${issue.issueNumber}: ${label}`);

    if (assetStatusMap[newStatus] && !extra.keepAssetStatus) {
      updateAssetStatus(issue.assetId, assetStatusMap[newStatus], currentActor);
    }
    notify(label);
  }

  function markOutOfService(assetId, issueId) {
    updateAssetStatus(assetId, "Out of Service", currentActor, "Critical safety issue identified — asset marked Out of Service");
    if (issueId) {
      setData((d) => ({
        ...d,
        issues: d.issues.map((i) => (i.id === issueId ? { ...i, priority: "Critical" } : i)),
      }));
    }
    notify("Asset marked Out of Service.", "danger");
  }

  function addMaintenanceNote(issueId, note) {
    const issue = data.issues.find((i) => i.id === issueId);
    if (!canTechnicianAct(issue)) {
      notify("You can only update issues assigned to you.", "danger");
      return;
    }
    if (note.cost !== "" && Number(note.cost) < 0) {
      notify("Maintenance cost cannot be negative.", "danger");
      return;
    }
    const asset = data.assets.find((a) => a.id === issue.assetId);
    if (note.nextServiceDate && note.nextServiceDate < note.date) {
      notify("Next service date cannot be before the maintenance completion date.", "danger");
      return;
    }
    const entry = {
      id: uid("M"),
      note: note.note.trim(),
      parts: note.parts.trim(),
      cost: note.cost === "" ? 0 : Number(note.cost),
      date: note.date || todayISO(),
      technician: role === "technician" ? activeTechnician : note.technician || TECHNICIANS[0],
      finalCondition: note.finalCondition,
      evidenceName: note.evidenceName || null,
    };
    setData((d) => ({
      ...d,
      issues: d.issues.map((i) => (i.id === issueId ? { ...i, maintenanceNotes: [entry, ...i.maintenanceNotes] } : i)),
      assets: d.assets.map((a) =>
        a.id === issue.assetId
          ? {
              ...a,
              lastServiceDate: entry.date,
              nextServiceDate: note.nextServiceDate || a.nextServiceDate,
              condition: entry.finalCondition || a.condition,
            }
          : a
      ),
    }));
    addHistory(
      issue.assetId,
      issueId,
      entry.technician,
      `Maintenance note added on ${issue.issueNumber}${entry.parts ? ` — parts: ${entry.parts}` : ""}`
    );
    notify("Maintenance note saved.");
  }

  /* -------------------------------- Reset ------------------------------------ */

  function resetDemo() {
    const fresh = seedData();
    setData(fresh);
    setView("dashboard");
    setSelectedAssetId(null);
    setSelectedIssueId(null);
    setConfirmReset(false);
    notify("Demo data reset.");
  }

  /* --------------------------------- Derived --------------------------------- */

  const selectedAsset = data.assets.find((a) => a.id === selectedAssetId) || null;
  const selectedIssue = data.issues.find((i) => i.id === selectedIssueId) || null;

  const assetIssues = (assetId) => data.issues.filter((i) => i.assetId === assetId);
  const assetHistory = (assetId) => data.history.filter((h) => h.assetId === assetId);
  const issueHistory = (issueId) => data.history.filter((h) => h.issueId === issueId);

  function openAsset(id) {
    setSelectedAssetId(id);
    setView("asset-detail");
  }
  function openPublicAsset(id) {
    setSelectedAssetId(id);
    setView("public");
  }
  function openIssue(id) {
    setSelectedIssueId(id);
    setView("issue-detail");
  }

  return (
    <div className="app-root">
      <style>{CSS}</style>
      <TopBar
        role={role}
        setRole={setRole}
        activeTechnician={activeTechnician}
        setActiveTechnician={setActiveTechnician}
        view={view}
        setView={setView}
        onReset={() => setConfirmReset(true)}
      />

      {toast && <div className={`toast toast-${toast.tone}`}>{toast.msg}</div>}

      {confirmReset && (
        <Modal onClose={() => setConfirmReset(false)} title="Reset demo data?">
          <p className="muted">
            This clears every asset, issue, and history record you've created and reloads the original
            seed data. This cannot be undone.
          </p>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button className="btn btn-danger" onClick={resetDemo}>
              Reset everything
            </button>
          </div>
        </Modal>
      )}

      <main className="main">
        {view === "dashboard" && (
          <Dashboard data={data} onOpenAsset={openAsset} onOpenIssue={openIssue} setView={setView} />
        )}

        {view === "assets" && (
          <AssetsView
            assets={data.assets}
            role={role}
            onOpen={openAsset}
            onOpenPublic={openPublicAsset}
            onNew={() => setView("new-asset")}
          />
        )}

        {view === "new-asset" && (role === "admin") && (
          <NewAssetForm
            suggestedCode={nextAssetCode}
            onCancel={() => setView("assets")}
            onCreate={createAsset}
          />
        )}

        {view === "asset-detail" && selectedAsset && (
          <AssetDetail
            asset={selectedAsset}
            role={role}
            issues={assetIssues(selectedAsset.id)}
            history={assetHistory(selectedAsset.id)}
            onBack={() => setView("assets")}
            onOpenPublic={() => openPublicAsset(selectedAsset.id)}
            onOpenIssue={openIssue}
            onRetire={() => retireAsset(selectedAsset.id)}
            onReport={() => setView("report-issue")}
          />
        )}

        {view === "public" && selectedAsset && (
          <PublicAssetPage
            asset={selectedAsset}
            history={assetHistory(selectedAsset.id).slice(0, 5)}
            onReport={() => setView("report-issue")}
            onBack={() => setView(role === "reporter" ? "dashboard" : "asset-detail")}
          />
        )}

        {view === "report-issue" && selectedAsset && (
          <ReportIssueForm
            asset={selectedAsset}
            onCancel={() => setView(role === "reporter" ? "public" : "asset-detail")}
            onSubmit={(form, aiSuggestion, aiEdited) => {
              const issue = submitIssue(selectedAsset.id, form, aiSuggestion, aiEdited);
              openIssue(issue.id);
            }}
          />
        )}

        {view === "issues" && (
          <IssuesView
            issues={data.issues}
            assets={data.assets}
            role={role}
            activeTechnician={activeTechnician}
            onOpen={openIssue}
          />
        )}

        {view === "issue-detail" && selectedIssue && (
          <IssueDetail
            issue={selectedIssue}
            asset={data.assets.find((a) => a.id === selectedIssue.assetId)}
            role={role}
            activeTechnician={activeTechnician}
            history={issueHistory(selectedIssue.id)}
            onBack={() => setView("issues")}
            onAssign={(tech) => assignIssue(selectedIssue.id, tech)}
            onTransition={(status, extra) => transitionIssue(selectedIssue.id, status, extra)}
            onOutOfService={() => markOutOfService(selectedIssue.assetId, selectedIssue.id)}
            onAddNote={(note) => addMaintenanceNote(selectedIssue.id, note)}
            notify={notify}
          />
        )}
      </main>
    </div>
  );
}

/* --------------------------------- TopBar ----------------------------------- */

function TopBar({ role, setRole, activeTechnician, setActiveTechnician, view, setView, onReset }) {
  const tabs = [
    { id: "dashboard", label: "Dashboard" },
    { id: "assets", label: "Assets" },
    { id: "issues", label: "Issues" },
  ];
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <span className="brand-mark"><Icon.Wrench /></span>
          <div>
            <div className="brand-name">MaintainIQ</div>
            <div className="brand-tag">Scan. Report. Diagnose. Maintain.</div>
          </div>
        </div>
        <nav className="tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`tab ${view === t.id ? "active" : ""}`}
              onClick={() => setView(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="topbar-right">
        <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="admin">Viewing as: Administrator</option>
          <option value="technician">Viewing as: Technician</option>
          <option value="supervisor">Viewing as: Supervisor</option>
          <option value="reporter">Viewing as: Reporter (public)</option>
        </select>
        {role === "technician" && (
          <select className="select" value={activeTechnician} onChange={(e) => setActiveTechnician(e.target.value)}>
            {TECHNICIANS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        <button className="btn btn-ghost btn-sm" onClick={onReset}>
          Reset demo data
        </button>
      </div>
    </header>
  );
}

/* -------------------------------- Dashboard --------------------------------- */

function Dashboard({ data, onOpenAsset, onOpenIssue, setView }) {
  const { assets, issues, history } = data;
  const counts = useMemo(() => {
    const byStatus = (list, key) =>
      list.reduce((acc, x) => ((acc[x[key]] = (acc[x[key]] || 0) + 1), acc), {});
    const assetStatus = byStatus(assets, "status");
    const openIssues = issues.filter((i) => !["Resolved", "Closed"].includes(i.status));
    const criticalOpen = openIssues.filter((i) => i.priority === "Critical");
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const resolvedThisMonth = issues.filter(
      (i) => i.resolvedAt && new Date(i.resolvedAt) >= startOfMonth
    );
    return { assetStatus, openIssues, criticalOpen, resolvedThisMonth };
  }, [assets, issues]);

  const cards = [
    { label: "Total assets", value: assets.length, tone: "muted" },
    { label: "Operational", value: counts.assetStatus["Operational"] || 0, tone: "ok" },
    { label: "Issue reported", value: counts.assetStatus["Issue Reported"] || 0, tone: "warn" },
    { label: "Out of service", value: counts.assetStatus["Out of Service"] || 0, tone: "danger" },
    { label: "Open issues", value: counts.openIssues.length, tone: "info" },
    { label: "Critical & open", value: counts.criticalOpen.length, tone: "critical" },
    { label: "Resolved this month", value: counts.resolvedThisMonth.length, tone: "ok" },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Operations dashboard</h1>
          <p className="muted">Live snapshot of every asset, issue, and maintenance action.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setView("assets")}>
          <Icon.Plus /> Register asset
        </button>
      </div>

      <div className="card-grid">
        {cards.map((c) => (
          <div key={c.label} className={`stat-card tone-${c.tone}`}>
            <div className="stat-value">{c.value}</div>
            <div className="stat-label">{c.label}</div>
          </div>
        ))}
      </div>

      <div className="two-col">
        <section className="panel">
          <h2>Open issues needing attention</h2>
          {counts.openIssues.length === 0 && <p className="muted">Nothing open — every issue is resolved or closed.</p>}
          <ul className="list">
            {counts.openIssues.slice(0, 6).map((i) => {
              const asset = assets.find((a) => a.id === i.assetId);
              return (
                <li key={i.id} className="list-row" onClick={() => onOpenIssue(i.id)}>
                  <div>
                    <div className="list-title">{i.title}</div>
                    <div className="muted small">
                      {i.issueNumber} · {asset?.name} · {asset?.code}
                    </div>
                  </div>
                  <div className="list-badges">
                    <PriorityBadge priority={i.priority} />
                    <StatusBadge status={i.status} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="panel">
          <h2>
            <Icon.Clock /> Recent activity
          </h2>
          <ul className="timeline">
            {history.slice(0, 8).map((h) => (
              <li key={h.id}>
                <div className="timeline-dot" />
                <div>
                  <div className="timeline-action">{h.action}</div>
                  <div className="muted small">
                    {h.actor} · {fmtDateTime(h.date)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/* --------------------------------- Assets ------------------------------------ */

function AssetsView({ assets, role, onOpen, onOpenPublic, onNew }) {
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [selected, setSelected] = useState([]);
  const [showBulk, setShowBulk] = useState(false);

  const filtered = assets.filter((a) => {
    const matchesQ =
      !q ||
      a.name.toLowerCase().includes(q.toLowerCase()) ||
      a.code.toLowerCase().includes(q.toLowerCase()) ||
      a.location.toLowerCase().includes(q.toLowerCase());
    const matchesStatus = statusFilter === "All" || a.status === statusFilter;
    const matchesCategory = categoryFilter === "All" || a.category === categoryFilter;
    return matchesQ && matchesStatus && matchesCategory;
  });

  function toggleSelect(id) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Assets</h1>
          <p className="muted">{assets.length} registered assets across the organization.</p>
        </div>
        <div className="row-gap">
          {selected.length > 0 && (
            <button className="btn btn-ghost" onClick={() => setShowBulk(true)}>
              <Icon.QR /> Print {selected.length} label{selected.length > 1 ? "s" : ""}
            </button>
          )}
          {role === "admin" && (
            <button className="btn btn-primary" onClick={onNew}>
              <Icon.Plus /> New asset
            </button>
          )}
        </div>
      </div>

      <div className="filter-bar">
        <div className="search-box">
          <Icon.Search />
          <input placeholder="Search by name, code, or location…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option>All</option>
          {ASSET_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option>All</option>
          {CATEGORIES.filter((c) => c !== "General").map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="empty">No assets match your search. Try a different keyword or clear filters.</div>
      ) : (
        <div className="asset-grid">
          {filtered.map((a) => (
            <div key={a.id} className="asset-card">
              <label className="asset-card-check" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" checked={selected.includes(a.id)} onChange={() => toggleSelect(a.id)} />
              </label>
              <div className="asset-card-main" onClick={() => onOpen(a.id)}>
                <img className="asset-card-qr" src={qrImgSrc(publicUrlFor(a.code), 80)} alt="" />
                <div className="asset-card-info">
                  <div className="asset-card-code">{a.code}</div>
                  <div className="asset-card-name">{a.name}</div>
                  <div className="muted small">{a.location}</div>
                  <div className="row-gap" style={{ marginTop: 6 }}>
                    <StatusBadge status={a.status} />
                    <span className="badge badge-muted">{a.category}</span>
                  </div>
                </div>
              </div>
              <div className="asset-card-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => onOpen(a.id)}>
                  Details
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => onOpenPublic(a.id)}>
                  Public page
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showBulk && (
        <Modal onClose={() => setShowBulk(false)} title="Bulk QR label sheet" wide>
          <div className="label-sheet">
            {assets
              .filter((a) => selected.includes(a.id))
              .map((a) => (
                <AssetTag key={a.id} asset={a} compact />
              ))}
          </div>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setShowBulk(false)}>
              Close
            </button>
            <button className="btn btn-primary" onClick={() => window.print()}>
              Print sheet
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function NewAssetForm({ suggestedCode, onCancel, onCreate }) {
  const [form, setForm] = useState({
    code: suggestedCode,
    name: "",
    category: CATEGORIES[0],
    location: "",
    condition: "Good",
    description: "",
    lastServiceDate: todayISO(),
    nextServiceDate: addDays(todayISO(), 90),
    assignedTechnician: TECHNICIANS[0],
  });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const valid = form.name.trim() && form.location.trim() && form.code.trim();

  return (
    <div className="page narrow">
      <button className="btn btn-ghost btn-sm" onClick={onCancel}>
        <Icon.Back /> Back to assets
      </button>
      <h1>Register a new asset</h1>
      <p className="muted">Every asset gets a unique code and an automatically generated QR code once saved.</p>

      <div className="form-grid">
        <Field label="Asset code (unique)">
          <input className="input" value={form.code} onChange={set("code")} />
        </Field>
        <Field label="Asset name">
          <input className="input" value={form.name} onChange={set("name")} placeholder="e.g. Classroom Projector 01" />
        </Field>
        <Field label="Category">
          <select className="select full" value={form.category} onChange={set("category")}>
            {CATEGORIES.filter((c) => c !== "General").map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Location">
          <input className="input" value={form.location} onChange={set("location")} placeholder="e.g. Block A · Room 104" />
        </Field>
        <Field label="Condition">
          <select className="select full" value={form.condition} onChange={set("condition")}>
            {CONDITIONS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Assigned technician">
          <select className="select full" value={form.assignedTechnician} onChange={set("assignedTechnician")}>
            {TECHNICIANS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Last service date">
          <input type="date" className="input" value={form.lastServiceDate} onChange={set("lastServiceDate")} />
        </Field>
        <Field label="Next service date">
          <input type="date" className="input" value={form.nextServiceDate} onChange={set("nextServiceDate")} />
        </Field>
        <Field label="Description" wide>
          <textarea className="textarea" rows={3} value={form.description} onChange={set("description")} />
        </Field>
      </div>

      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!valid} onClick={() => onCreate(form)}>
          <Icon.Plus /> Register asset
        </button>
      </div>
    </div>
  );
}

function Field({ label, children, wide }) {
  return (
    <div className={`field ${wide ? "field-wide" : ""}`}>
      <label>{label}</label>
      {children}
    </div>
  );
}

/* ------------------------------ Asset Detail --------------------------------- */

function AssetDetail({ asset, role, issues, history, onBack, onOpenPublic, onOpenIssue, onRetire, onReport }) {
  const [showLabel, setShowLabel] = useState(false);
  const recurring = issues.length >= 3;

  return (
    <div className="page">
      <button className="btn btn-ghost btn-sm" onClick={onBack}>
        <Icon.Back /> Back to assets
      </button>

      <div className="detail-head">
        <div>
          <div className="row-gap">
            <h1>{asset.name}</h1>
            <StatusBadge status={asset.status} />
            {recurring && <span className="badge badge-warn">Recurring failures</span>}
          </div>
          <p className="muted mono">{asset.code} · {asset.category} · {asset.location}</p>
        </div>
        <div className="row-gap">
          <button className="btn btn-ghost" onClick={() => setShowLabel(true)}>
            <Icon.QR /> QR &amp; label
          </button>
          <button className="btn btn-ghost" onClick={onOpenPublic}>
            Open public page
          </button>
          {role === "admin" && asset.status !== "Retired" && (
            <button className="btn btn-danger-ghost" onClick={onRetire}>
              Retire asset
            </button>
          )}
        </div>
      </div>

      <div className="two-col">
        <section className="panel">
          <h2>Asset details</h2>
          <dl className="def-list">
            <dt>Condition</dt>
            <dd>{asset.condition}</dd>
            <dt>Last service</dt>
            <dd>{fmtDate(asset.lastServiceDate)}</dd>
            <dt>Next service due</dt>
            <dd>{fmtDate(asset.nextServiceDate)}</dd>
            <dt>Assigned technician</dt>
            <dd>{asset.assignedTechnician}</dd>
            <dt>Registered</dt>
            <dd>{fmtDate(asset.createdAt)}</dd>
          </dl>
          {asset.description && <p className="muted">{asset.description}</p>}
          <button className="btn btn-primary" onClick={onReport} disabled={asset.status === "Retired"}>
            Report an issue
          </button>
        </section>

        <section className="panel">
          <h2>Issues for this asset ({issues.length})</h2>
          {issues.length === 0 && <p className="muted">No issues reported yet.</p>}
          <ul className="list">
            {issues.map((i) => (
              <li key={i.id} className="list-row" onClick={() => onOpenIssue(i.id)}>
                <div>
                  <div className="list-title">{i.title}</div>
                  <div className="muted small">{i.issueNumber} · {fmtDate(i.createdAt)}</div>
                </div>
                <div className="list-badges">
                  <PriorityBadge priority={i.priority} />
                  <StatusBadge status={i.status} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel">
        <h2>
          <Icon.Clock /> Asset history
        </h2>
        <ul className="timeline">
          {history.map((h) => (
            <li key={h.id}>
              <div className="timeline-dot" />
              <div>
                <div className="timeline-action">{h.action}</div>
                <div className="muted small">
                  {h.actor} · {fmtDateTime(h.date)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {showLabel && (
        <Modal onClose={() => setShowLabel(false)} title="QR code & printable label">
          <AssetTag asset={asset} />
          <div className="row-gap" style={{ marginTop: 16 }}>
            <a className="btn btn-ghost" href={qrImgSrc(publicUrlFor(asset.code), 400)} target="_blank" rel="noreferrer" download>
              Download QR
            </a>
            <button
              className="btn btn-ghost"
              onClick={() => {
                navigator.clipboard?.writeText(publicUrlFor(asset.code));
              }}
            >
              Copy public link
            </button>
            <button className="btn btn-primary" onClick={() => window.print()}>
              Print label
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------ Public Asset Page ----------------------------- */

function PublicAssetPage({ asset, history, onReport, onBack }) {
  const retired = asset.status === "Retired";
  return (
    <div className="page narrow public-page">
      <button className="btn btn-ghost btn-sm" onClick={onBack}>
        <Icon.Back /> Back
      </button>
      <div className="public-card">
        <div className="public-card-top">
          <div>
            <div className="muted mono">{asset.code}</div>
            <h1>{asset.name}</h1>
            <p className="muted">{asset.location}</p>
          </div>
          <img className="asset-card-qr" src={qrImgSrc(publicUrlFor(asset.code), 96)} alt="" />
        </div>

        <div className="row-gap" style={{ margin: "12px 0" }}>
          <StatusBadge status={asset.status} />
          {retired && <span className="badge badge-muted">This asset is retired</span>}
        </div>

        <dl className="def-list">
          <dt>Category</dt>
          <dd>{asset.category}</dd>
          <dt>Current condition</dt>
          <dd>{asset.condition}</dd>
          <dt>Last service</dt>
          <dd>{fmtDate(asset.lastServiceDate)}</dd>
          <dt>Next service due</dt>
          <dd>{fmtDate(asset.nextServiceDate)}</dd>
        </dl>

        <h3>Recent activity</h3>
        {history.length === 0 && <p className="muted small">No recent activity to show.</p>}
        <ul className="timeline">
          {history.map((h) => (
            <li key={h.id}>
              <div className="timeline-dot" />
              <div>
                <div className="timeline-action">{h.action.split(":")[0]}</div>
                <div className="muted small">{fmtDate(h.date)}</div>
              </div>
            </li>
          ))}
        </ul>

        <button className="btn btn-primary full" onClick={onReport} disabled={retired}>
          Report an issue with this asset
        </button>
        {retired && <p className="muted small center">Retired assets can no longer receive new issue reports.</p>}
      </div>
    </div>
  );
}

/* ------------------------------ Report Issue Form ----------------------------- */

function ReportIssueForm({ asset, onCancel, onSubmit }) {
  const [complaint, setComplaint] = useState("");
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiError, setAiError] = useState(null);
  const [form, setForm] = useState({
    title: "",
    category: "General",
    priority: "Medium",
    description: "",
    reporterName: "",
    reporterContact: "",
    evidenceName: null,
  });
  const [edited, setEdited] = useState(false);

  async function runTriage() {
    if (!complaint.trim()) return;
    setLoadingAI(true);
    setAiError(null);
    try {
      const result = await runAITriage(complaint.trim(), asset);
      setAiResult(result);
      setForm((f) => ({
        ...f,
        title: result.title,
        category: result.category,
        priority: result.priority,
        description: complaint.trim(),
      }));
      if (result._fallback) {
        setAiError("AI triage service was unavailable — showing a rule-based suggestion instead. Please review carefully.");
      }
      setEdited(false);
    } catch (e) {
      setAiError("Could not generate a suggestion. You can still fill in the details manually below.");
    } finally {
      setLoadingAI(false);
    }
  }

  function markEdited(k) {
    return (e) => {
      setForm((f) => ({ ...f, [k]: e.target.value }));
      if (aiResult) setEdited(true);
    };
  }

  const valid = form.title.trim() && form.description.trim();

  return (
    <div className="page narrow">
      <button className="btn btn-ghost btn-sm" onClick={onCancel}>
        <Icon.Back /> Cancel
      </button>
      <h1>Report an issue</h1>
      <p className="muted mono">{asset.name} · {asset.code} · {asset.location}</p>

      <section className="panel">
        <h2>
          <Icon.Sparkle /> Describe the problem
        </h2>
        <p className="muted small">
          Write what you're seeing in plain language. AI Issue Triage will suggest a title, category,
          priority, possible causes, and safe initial checks — you can review and edit everything before
          submitting.
        </p>
        <textarea
          className="textarea"
          rows={4}
          placeholder='e.g. "The AC is leaking water, making unusual noise, and cooling is weak."'
          value={complaint}
          onChange={(e) => setComplaint(e.target.value)}
        />
        <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
          <button className="btn btn-primary" onClick={runTriage} disabled={!complaint.trim() || loadingAI}>
            {loadingAI ? "Analyzing…" : <><Icon.Sparkle /> Get AI suggestion</>}
          </button>
        </div>
        {aiError && <p className="notice notice-warn">{aiError}</p>}

        {aiResult && (
          <div className="ai-box">
            <div className="ai-box-head">AI suggestion {edited && <span className="badge badge-muted">edited by you</span>}</div>
            {aiResult.possibleCauses?.length > 0 && (
              <>
                <div className="ai-box-label">Possible causes</div>
                <ul className="bullets">
                  {aiResult.possibleCauses.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </>
            )}
            {aiResult.initialChecks?.length > 0 && (
              <>
                <div className="ai-box-label">Safe initial checks</div>
                <ul className="bullets">
                  {aiResult.initialChecks.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </>
            )}
            {aiResult.recurringWarning && <p className="notice notice-warn">{aiResult.recurringWarning}</p>}
            <p className="muted small">This is advisory only — a qualified technician makes the final call.</p>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Issue details {aiResult && <span className="muted small">(review and edit before submitting)</span>}</h2>
        <div className="form-grid">
          <Field label="Title" wide>
            <input className="input" value={form.title} onChange={markEdited("title")} />
          </Field>
          <Field label="Category">
            <select className="select full" value={form.category} onChange={markEdited("category")}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select className="select full" value={form.priority} onChange={markEdited("priority")}>
              {PRIORITIES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Full description" wide>
            <textarea className="textarea" rows={3} value={form.description} onChange={markEdited("description")} />
          </Field>
          <Field label="Your name">
            <input className="input" value={form.reporterName} onChange={markEdited("reporterName")} placeholder="Optional" />
          </Field>
          <Field label="Contact (email or phone)">
            <input className="input" value={form.reporterContact} onChange={markEdited("reporterContact")} placeholder="Optional" />
          </Field>
          <Field label="Evidence (photo/video filename)" wide>
            <input
              type="file"
              className="input"
              onChange={(e) => setForm((f) => ({ ...f, evidenceName: e.target.files?.[0]?.name || null }))}
            />
          </Field>
        </div>
      </section>

      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!valid} onClick={() => onSubmit(form, aiResult, edited)}>
          Submit issue
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------- Issues ------------------------------------ */

function IssuesView({ issues, assets, role, activeTechnician, onOpen }) {
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [mineOnly, setMineOnly] = useState(role === "technician");

  const filtered = issues.filter((i) => {
    const asset = assets.find((a) => a.id === i.assetId);
    const matchesQ =
      !q ||
      i.title.toLowerCase().includes(q.toLowerCase()) ||
      i.issueNumber.toLowerCase().includes(q.toLowerCase()) ||
      asset?.name.toLowerCase().includes(q.toLowerCase());
    const matchesStatus = statusFilter === "All" || i.status === statusFilter;
    const matchesPriority = priorityFilter === "All" || i.priority === priorityFilter;
    const matchesMine = !mineOnly || role !== "technician" || i.assignedTo === activeTechnician;
    return matchesQ && matchesStatus && matchesPriority && matchesMine;
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Issues</h1>
          <p className="muted">{issues.length} total issues logged across all assets.</p>
        </div>
      </div>

      <div className="filter-bar">
        <div className="search-box">
          <Icon.Search />
          <input placeholder="Search by title, issue #, or asset…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option>All</option>
          {ISSUE_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className="select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
          <option>All</option>
          {PRIORITIES.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        {role === "technician" && (
          <label className="checkbox-inline">
            <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />
            My issues only
          </label>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty">No issues match your search.</div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Issue</th>
              <th>Asset</th>
              <th>Category</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Assigned to</th>
              <th>Reported</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((i) => {
              const asset = assets.find((a) => a.id === i.assetId);
              return (
                <tr key={i.id} onClick={() => onOpen(i.id)}>
                  <td>
                    <div className="list-title">{i.title}</div>
                    <div className="muted small mono">{i.issueNumber}</div>
                  </td>
                  <td>{asset?.name}</td>
                  <td>{i.category}</td>
                  <td>
                    <PriorityBadge priority={i.priority} />
                  </td>
                  <td>
                    <StatusBadge status={i.status} />
                  </td>
                  <td>{i.assignedTo || "—"}</td>
                  <td className="muted small">{fmtDate(i.createdAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* -------------------------------- Issue Detail --------------------------------- */

function IssueDetail({
  issue,
  asset,
  role,
  activeTechnician,
  history,
  onBack,
  onAssign,
  onTransition,
  onOutOfService,
  onAddNote,
  notify,
}) {
  const [noteForm, setNoteForm] = useState({
    note: "",
    parts: "",
    cost: "",
    date: todayISO(),
    finalCondition: asset?.condition || "Good",
    nextServiceDate: "",
    technician: activeTechnician,
  });
  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const canAct = role !== "technician" || issue.assignedTo === activeTechnician;
  const isClosed = issue.status === "Closed";
  const isTerminal = ["Resolved", "Closed"].includes(issue.status);

  async function handleSummary() {
    setLoadingSummary(true);
    const s = await generateMaintenanceSummary(issue, asset);
    setSummary(s);
    setLoadingSummary(false);
  }

  function submitNote(e) {
    e.preventDefault();
    if (!noteForm.note.trim()) {
      notify("Add a note describing the work performed.", "danger");
      return;
    }
    onAddNote(noteForm);
    setNoteForm((f) => ({ ...f, note: "", parts: "", cost: "" }));
  }

  return (
    <div className="page">
      <button className="btn btn-ghost btn-sm" onClick={onBack}>
        <Icon.Back /> Back to issues
      </button>

      <div className="detail-head">
        <div>
          <div className="row-gap">
            <h1>{issue.title}</h1>
            <PriorityBadge priority={issue.priority} />
            <StatusBadge status={issue.status} />
          </div>
          <p className="muted mono">
            {issue.issueNumber} · {asset?.name} ({asset?.code}) · reported {fmtDateTime(issue.createdAt)} by{" "}
            {issue.reporterName}
          </p>
        </div>
      </div>

      {!canAct && (
        <p className="notice notice-warn">
          This issue is assigned to {issue.assignedTo || "another technician"}. You can view it, but only the
          assigned technician can update it.
        </p>
      )}
      {isClosed && <p className="notice notice-warn">This issue is closed and cannot be edited until reopened.</p>}

      <div className="two-col">
        <section className="panel">
          <h2>Details</h2>
          <p>{issue.description}</p>
          <dl className="def-list">
            <dt>Category</dt>
            <dd>{issue.category}</dd>
            <dt>Reporter contact</dt>
            <dd>{issue.reporterContact || "—"}</dd>
            <dt>Evidence</dt>
            <dd>{issue.evidenceName || "None attached"}</dd>
            <dt>Assigned to</dt>
            <dd>{issue.assignedTo || "Unassigned"}</dd>
          </dl>

          {issue.aiSuggestion && (
            <div className="ai-box">
              <div className="ai-box-head">
                <Icon.Sparkle /> AI Issue Triage {issue.aiEdited && <span className="badge badge-muted">edited by reporter</span>}
              </div>
              <div className="ai-box-label">Suggested title</div>
              <p>{issue.aiSuggestion.title}</p>
              {issue.aiSuggestion.possibleCauses?.length > 0 && (
                <>
                  <div className="ai-box-label">Possible causes</div>
                  <ul className="bullets">
                    {issue.aiSuggestion.possibleCauses.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </>
              )}
              {issue.aiSuggestion.initialChecks?.length > 0 && (
                <>
                  <div className="ai-box-label">Safe initial checks</div>
                  <ul className="bullets">
                    {issue.aiSuggestion.initialChecks.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {role === "admin" && !issue.assignedTo && (
            <div className="assign-row">
              <label>Assign technician</label>
              <div className="row-gap">
                <select
                  className="select"
                  onChange={(e) => e.target.value && onAssign(e.target.value)}
                  defaultValue=""
                >
                  <option value="" disabled>
                    Choose a technician…
                  </option>
                  {TECHNICIANS.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {role === "admin" && issue.assignedTo && !isTerminal && (
            <div className="assign-row">
              <label>Reassign technician</label>
              <select className="select" value={issue.assignedTo} onChange={(e) => onAssign(e.target.value)}>
                {TECHNICIANS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
          )}

          <div className="workflow-actions">
            {canAct && issue.status === "Assigned" && (
              <button className="btn btn-ghost" onClick={() => onTransition("Inspection Started")}>
                Start inspection
              </button>
            )}
            {canAct && issue.status === "Inspection Started" && (
              <>
                <button className="btn btn-ghost" onClick={() => onTransition("Maintenance In Progress")}>
                  Begin repair
                </button>
                <button className="btn btn-danger-ghost" onClick={onOutOfService}>
                  Mark critical / out of service
                </button>
              </>
            )}
            {canAct && issue.status === "Maintenance In Progress" && (
              <button className="btn btn-ghost" onClick={() => onTransition("Waiting for Parts")}>
                Waiting for parts
              </button>
            )}
            {canAct && issue.status === "Waiting for Parts" && (
              <button className="btn btn-ghost" onClick={() => onTransition("Maintenance In Progress")}>
                Resume repair
              </button>
            )}
            {canAct && ["Maintenance In Progress", "Waiting for Parts", "Inspection Started"].includes(issue.status) && (
              <button className="btn btn-primary" onClick={() => onTransition("Resolved")}>
                Mark resolved
              </button>
            )}
            {(role === "admin" || role === "supervisor") && issue.status === "Resolved" && (
              <button className="btn btn-primary" onClick={() => onTransition("Closed")}>
                Close issue
              </button>
            )}
            {(role === "admin" || role === "supervisor" || canAct) && isTerminal && (
              <button className="btn btn-ghost" onClick={() => onTransition("Reopened")}>
                Reopen issue
              </button>
            )}
          </div>
        </section>

        <section className="panel">
          <h2>Maintenance record</h2>
          {issue.maintenanceNotes.length === 0 && (
            <p className="muted small">No maintenance notes yet. A note is required before this issue can be resolved.</p>
          )}
          <ul className="notes-list">
            {issue.maintenanceNotes.map((n) => (
              <li key={n.id}>
                <div className="row-gap" style={{ justifyContent: "space-between" }}>
                  <strong>{n.technician}</strong>
                  <span className="muted small">{fmtDate(n.date)}</span>
                </div>
                <p>{n.note}</p>
                <div className="muted small">
                  {n.parts && <>Parts: {n.parts} · </>}
                  Cost: {n.cost ? `Rs. ${n.cost}` : "—"} · Final condition: {n.finalCondition}
                  {n.evidenceName && <> · Evidence: {n.evidenceName}</>}
                </div>
              </li>
            ))}
          </ul>

          {canAct && !isClosed && (
            <form className="form-grid" onSubmit={submitNote} style={{ marginTop: 12 }}>
              <Field label="Work performed / findings" wide>
                <textarea
                  className="textarea"
                  rows={3}
                  value={noteForm.note}
                  onChange={(e) => setNoteForm((f) => ({ ...f, note: e.target.value }))}
                  placeholder="e.g. HDMI cable found damaged, replaced with new cable, tested display."
                />
              </Field>
              <Field label="Parts used">
                <input
                  className="input"
                  value={noteForm.parts}
                  onChange={(e) => setNoteForm((f) => ({ ...f, parts: e.target.value }))}
                  placeholder="e.g. HDMI cable (2m)"
                />
              </Field>
              <Field label="Cost (Rs.)">
                <input
                  type="number"
                  min="0"
                  className="input"
                  value={noteForm.cost}
                  onChange={(e) => setNoteForm((f) => ({ ...f, cost: e.target.value }))}
                />
              </Field>
              <Field label="Date">
                <input
                  type="date"
                  className="input"
                  value={noteForm.date}
                  onChange={(e) => setNoteForm((f) => ({ ...f, date: e.target.value }))}
                />
              </Field>
              <Field label="Asset condition after work">
                <select
                  className="select full"
                  value={noteForm.finalCondition}
                  onChange={(e) => setNoteForm((f) => ({ ...f, finalCondition: e.target.value }))}
                >
                  {CONDITIONS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Next service date (optional)">
                <input
                  type="date"
                  className="input"
                  value={noteForm.nextServiceDate}
                  onChange={(e) => setNoteForm((f) => ({ ...f, nextServiceDate: e.target.value }))}
                />
              </Field>
              <Field label="Evidence (photo/video filename)" wide>
                <input
                  type="file"
                  className="input"
                  onChange={(e) => setNoteForm((f) => ({ ...f, evidenceName: e.target.files?.[0]?.name || null }))}
                />
              </Field>
              <div className="field-wide">
                <button className="btn btn-primary" type="submit">
                  Save maintenance note
                </button>
              </div>
            </form>
          )}

          {issue.maintenanceNotes.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <button className="btn btn-ghost" onClick={handleSummary} disabled={loadingSummary}>
                <Icon.Sparkle /> {loadingSummary ? "Generating…" : "Generate AI maintenance summary"}
              </button>
              {summary && <div className="ai-box"><div className="ai-box-label">AI summary</div><p>{summary}</p></div>}
            </div>
          )}
        </section>
      </div>

      <section className="panel">
        <h2>
          <Icon.Clock /> Issue history
        </h2>
        <ul className="timeline">
          {history.map((h) => (
            <li key={h.id}>
              <div className="timeline-dot" />
              <div>
                <div className="timeline-action">{h.action}</div>
                <div className="muted small">
                  {h.actor} · {fmtDateTime(h.date)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ---------------------------------- Modal ------------------------------------- */

function Modal({ title, children, onClose, wide }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal ${wide ? "modal-wide" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ----------------------------------- CSS --------------------------------------- */

const CSS = `
:root {
  --paper: #F5F2EA;
  --paper-2: #FFFFFF;
  --ink: #1C1B17;
  --graphite: #22282F;
  --graphite-2: #2C333B;
  --steel: #767065;
  --line: #DCD4C0;
  --line-strong: #C7BCA0;
  --amber: #D98E1F;
  --amber-soft: #F5E3C2;
  --teal: #2C7A6E;
  --teal-soft: #DCEFEA;
  --rust: #B8442C;
  --rust-soft: #F5DBD3;
  --indigo: #3E5AA6;
  --indigo-soft: #DEE4F3;
  --sans: 'Segoe UI', system-ui, -apple-system, sans-serif;
  --mono: 'Consolas', 'SFMono-Regular', ui-monospace, monospace;
}
* { box-sizing: border-box; }
.app-root {
  font-family: var(--sans);
  background: var(--paper);
  color: var(--ink);
  min-height: 100vh;
}
.mono { font-family: var(--mono); }
.muted { color: var(--steel); }
.small { font-size: 12.5px; }
.center { text-align: center; }
h1 { font-size: 26px; margin: 4px 0 4px; letter-spacing: -0.01em; }
h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--graphite); margin: 0 0 12px; display:flex; align-items:center; gap:6px; }
h3 { font-size: 14px; margin: 16px 0 8px; }
p { line-height: 1.5; margin: 6px 0; }

/* Topbar */
.topbar {
  background: var(--graphite);
  color: #EFEAE0;
  padding: 10px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  border-bottom: 3px solid var(--amber);
}
.topbar-left { display: flex; align-items: center; gap: 28px; flex-wrap: wrap; }
.brand { display: flex; align-items: center; gap: 10px; }
.brand-mark {
  width: 34px; height: 34px; border-radius: 6px;
  background: var(--amber); color: var(--graphite);
  display: flex; align-items: center; justify-content: center; font-size: 18px;
}
.brand-name { font-weight: 700; font-size: 16px; letter-spacing: 0.02em; }
.brand-tag { font-size: 11px; color: #B7AF9F; letter-spacing: 0.04em; }
.tabs { display: flex; gap: 4px; }
.tab {
  background: transparent; border: none; color: #C9C2B2; padding: 7px 14px;
  border-radius: 6px; cursor: pointer; font-size: 13.5px; font-weight: 600;
}
.tab:hover { background: var(--graphite-2); }
.tab.active { background: var(--amber); color: var(--graphite); }
.topbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* Buttons & inputs */
.btn {
  font-family: var(--sans); font-size: 13.5px; font-weight: 600; cursor: pointer;
  padding: 9px 14px; border-radius: 7px; border: 1px solid transparent;
  display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
  transition: transform 0.05s ease;
}
.btn:active { transform: scale(0.98); }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-primary { background: var(--amber); color: #241C0C; }
.btn-primary:hover:not(:disabled) { background: #C67F16; }
.btn-ghost { background: var(--paper-2); border-color: var(--line-strong); color: var(--ink); }
.btn-ghost:hover:not(:disabled) { background: #EFE9D9; }
.btn-danger { background: var(--rust); color: #fff; }
.btn-danger-ghost { background: var(--rust-soft); color: var(--rust); border-color: transparent; }
.btn-sm { padding: 6px 10px; font-size: 12.5px; }
.btn.full { width: 100%; justify-content: center; margin-top: 12px; }
.select, .input, .textarea {
  font-family: var(--sans); font-size: 13.5px; padding: 8px 10px;
  border: 1px solid var(--line-strong); border-radius: 7px; background: var(--paper-2); color: var(--ink);
}
.select.full, .input, .textarea { width: 100%; }
.textarea { resize: vertical; font-family: var(--sans); }
.checkbox-inline { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--steel); }

/* Layout */
.main { padding: 24px; max-width: 1180px; margin: 0 auto; }
.page.narrow { max-width: 720px; margin: 0 auto; }
.page-head { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 18px; }
.detail-head { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin: 14px 0 20px; }
.row-gap { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.two-col { display: grid; grid-template-columns: 1.1fr 1fr; gap: 18px; margin-top: 18px; }
@media (max-width: 860px) { .two-col { grid-template-columns: 1fr; } }

/* Panels & cards */
.panel {
  background: var(--paper-2); border: 1px solid var(--line); border-radius: 12px;
  padding: 18px 20px; margin-bottom: 18px;
}
.card-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-bottom: 6px; }
.stat-card { background: var(--paper-2); border: 1px solid var(--line); border-radius: 10px; padding: 14px 16px; border-left: 4px solid var(--steel); }
.stat-card.tone-ok { border-left-color: var(--teal); }
.stat-card.tone-warn { border-left-color: var(--amber); }
.stat-card.tone-danger { border-left-color: var(--rust); }
.stat-card.tone-info { border-left-color: var(--indigo); }
.stat-card.tone-critical { border-left-color: var(--rust); background: var(--rust-soft); }
.stat-value { font-size: 24px; font-weight: 700; font-family: var(--mono); }
.stat-label { font-size: 12px; color: var(--steel); margin-top: 2px; }

/* Badges */
.badge { font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 20px; letter-spacing: 0.02em; display: inline-block; }
.badge-ok { background: var(--teal-soft); color: var(--teal); }
.badge-warn { background: var(--amber-soft); color: #8A5A0F; }
.badge-danger { background: var(--rust-soft); color: var(--rust); }
.badge-critical { background: var(--rust); color: #fff; }
.badge-info { background: var(--indigo-soft); color: var(--indigo); }
.badge-muted { background: #EDE8DA; color: var(--steel); }

/* Lists */
.list { list-style: none; margin: 0; padding: 0; }
.list-row {
  display: flex; justify-content: space-between; align-items: center;
  padding: 10px 6px; border-bottom: 1px solid var(--line); cursor: pointer; gap: 10px;
}
.list-row:hover { background: #FAF7EF; }
.list-row:last-child { border-bottom: none; }
.list-title { font-weight: 600; font-size: 13.5px; }
.list-badges { display: flex; gap: 6px; flex-shrink: 0; }

/* Timeline */
.timeline { list-style: none; margin: 0; padding: 0; }
.timeline li { display: flex; gap: 10px; padding: 7px 0; }
.timeline-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--amber); margin-top: 6px; flex-shrink: 0; }
.timeline-action { font-size: 13px; font-weight: 500; }

/* Search / filter bar */
.filter-bar { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; align-items: center; }
.search-box { display: flex; align-items: center; gap: 6px; border: 1px solid var(--line-strong); background: var(--paper-2); padding: 8px 10px; border-radius: 7px; flex: 1; min-width: 200px; }
.search-box input { border: none; outline: none; background: transparent; font-size: 13.5px; width: 100%; }

/* Asset grid & tags */
.asset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
.asset-card { background: var(--paper-2); border: 1px solid var(--line); border-radius: 12px; position: relative; overflow: hidden; }
.asset-card-check { position: absolute; top: 8px; right: 8px; z-index: 2; }
.asset-card-main { display: flex; gap: 12px; padding: 14px; cursor: pointer; }
.asset-card-qr { width: 60px; height: 60px; border-radius: 6px; border: 1px solid var(--line); background: #fff; }
.asset-card-code { font-family: var(--mono); font-size: 11px; color: var(--steel); }
.asset-card-name { font-weight: 700; font-size: 14px; margin: 2px 0; }
.asset-card-actions { display: flex; border-top: 1px solid var(--line); }
.asset-card-actions .btn { flex: 1; justify-content: center; border-radius: 0; border: none; }
.asset-card-actions .btn:first-child { border-right: 1px solid var(--line); }

.asset-tag {
  display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center;
  border: 2px dashed var(--line-strong); border-radius: 10px; padding: 14px 16px;
  background: #fff; position: relative; margin-bottom: 10px;
}
.asset-tag-hole { position: absolute; top: 10px; left: -8px; width: 16px; height: 16px; background: var(--paper); border-radius: 50%; border: 2px dashed var(--line-strong); }
.asset-tag-org { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--steel); }
.asset-tag-name { font-weight: 700; font-size: 15px; margin: 2px 0; }
.asset-tag-meta { font-size: 12px; color: var(--steel); }
.asset-tag-code { font-family: var(--mono); font-size: 13px; margin-top: 4px; letter-spacing: 0.06em; }
.asset-tag-instruction { font-size: 10.5px; color: var(--steel); margin-top: 4px; }
.asset-tag-qr { width: 90px; height: 90px; }
.asset-tag.compact { display: inline-grid; margin: 6px; }
.label-sheet { display: flex; flex-wrap: wrap; gap: 8px; }

/* Public page */
.public-page { padding-top: 10px; }
.public-card { background: var(--paper-2); border: 1px solid var(--line); border-radius: 14px; padding: 22px; margin-top: 10px; }
.public-card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }

/* Forms */
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 10px; }
.field { display: flex; flex-direction: column; gap: 5px; }
.field-wide { grid-column: 1 / -1; }
.field label { font-size: 12px; font-weight: 600; color: var(--steel); text-transform: uppercase; letter-spacing: 0.03em; }
@media (max-width: 640px) { .form-grid { grid-template-columns: 1fr; } }

/* AI box */
.ai-box { background: var(--indigo-soft); border: 1px solid #C4CFEC; border-radius: 10px; padding: 14px 16px; margin-top: 14px; }
.ai-box-head { font-weight: 700; font-size: 13px; display: flex; align-items: center; gap: 6px; margin-bottom: 8px; color: var(--indigo); }
.ai-box-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--steel); margin-top: 8px; }
.bullets { margin: 4px 0; padding-left: 18px; }
.bullets li { font-size: 13.5px; margin: 2px 0; }

.notice { padding: 10px 14px; border-radius: 8px; font-size: 13px; }
.notice-warn { background: var(--amber-soft); color: #8A5A0F; }

/* Def list */
.def-list { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; font-size: 13.5px; margin: 8px 0 14px; }
.def-list dt { color: var(--steel); }
.def-list dd { margin: 0; font-weight: 600; }

/* Table */
.table { width: 100%; border-collapse: collapse; background: var(--paper-2); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.table th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--steel); padding: 10px 12px; border-bottom: 1px solid var(--line); }
.table td { padding: 10px 12px; border-bottom: 1px solid var(--line); font-size: 13.5px; }
.table tr:hover td { background: #FAF7EF; cursor: pointer; }
.table tr:last-child td { border-bottom: none; }

/* Assign / workflow */
.assign-row { margin-top: 14px; display: flex; flex-direction: column; gap: 6px; }
.assign-row label { font-size: 12px; font-weight: 600; color: var(--steel); text-transform: uppercase; }
.workflow-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 16px; }
.notes-list { list-style: none; margin: 0; padding: 0; }
.notes-list li { border-bottom: 1px solid var(--line); padding: 10px 0; font-size: 13.5px; }
.notes-list li:last-child { border-bottom: none; }

/* Modal */
.modal-overlay { position: fixed; inset: 0; background: rgba(28,27,23,0.55); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 16px; }
.modal { background: var(--paper-2); border-radius: 12px; width: 100%; max-width: 440px; max-height: 88vh; overflow-y: auto; }
.modal-wide { max-width: 680px; }
.modal-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--line); }
.modal-close { background: none; border: none; font-size: 22px; cursor: pointer; color: var(--steel); line-height: 1; }
.modal-body { padding: 18px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }

/* Empty state & toast */
.empty { padding: 40px 20px; text-align: center; color: var(--steel); background: var(--paper-2); border: 1px dashed var(--line-strong); border-radius: 10px; }
.toast {
  position: fixed; top: 16px; right: 16px; z-index: 100; padding: 12px 18px; border-radius: 8px;
  font-size: 13.5px; font-weight: 600; box-shadow: 0 6px 18px rgba(0,0,0,0.15); background: var(--graphite); color: #fff;
}
.toast-danger { background: var(--rust); }

@media print {
  .topbar, .btn, .modal-close, .asset-card-check { display: none !important; }
  .modal-overlay { position: static; background: none; }
  .modal { box-shadow: none; max-height: none; }
}
`;