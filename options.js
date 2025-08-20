const DEFAULTS = {
  scope: "currentWindow",
  includePinned: false,
  closeOriginals: false,
  groupNoFaviconBy: "origin"
};

async function load() {
  const opts = { ...DEFAULTS, ...(await chrome.storage.sync.get(DEFAULTS)) };
  for (const [k, v] of Object.entries(opts)) {
    const el = document.getElementById(k);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = Boolean(v);
    else el.value = String(v);
  }
}

async function save() {
  const payload = {
    scope: document.getElementById("scope").value,
    includePinned: document.getElementById("includePinned").checked,
    closeOriginals: document.getElementById("closeOriginals").checked,
    groupNoFaviconBy: document.getElementById("groupNoFaviconBy").value
  };
  await chrome.storage.sync.set(payload);
  const status = document.getElementById("status");
  status.textContent = "Saved.";
  setTimeout(() => (status.textContent = ""), 1200);
}

document.getElementById("save").addEventListener("click", () => {
  save().catch(err => alert("Save failed: " + err));
});

load().catch(err => console.error(err));
