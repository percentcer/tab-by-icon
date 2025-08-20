// Favicon Tab Grouper — background service worker (MV3)

const DEFAULTS = {
  scope: "currentWindow",         // "currentWindow" | "allWindows"
  includePinned: false,           // include pinned tabs in grouping
  closeOriginals: false,          // close original tabs after creating summary page
  groupNoFaviconBy: "origin"      // "origin" | "none" — how to group tabs that lack a favicon
};

async function getOptions() {
  const stored = await chrome.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...stored };
}

function pickGroupKey(tab, opts) {
  // Primary key: exact favicon URL
  if (tab.favIconUrl && tab.favIconUrl.trim()) {
    return `fav:${tab.favIconUrl.trim()}`;
  }

  // Fallback for no-favicon tabs
  if (opts.groupNoFaviconBy === "origin") {
    try {
      const u = new URL(tab.url);
      return `orig:${u.origin}`;
    } catch {
      return "none";
    }
  }
  return "none";
}

function tabEligible(tab, opts) {
  if (!tab || tab.discarded) {
    // Discarded tabs still have URL & favicon; keep them (people often want them).
    // If you want to skip discarded, uncomment:
    // return false;
  }
  if (!tab.url) return false;
  if (tab.incognito) return false; // don’t cross incognito boundaries
  if (!opts.includePinned && tab.pinned) return false;

  // Limit to http(s) user content; skip chrome://, edge://, chrome-extension://, file:// etc.
  try {
    const u = new URL(tab.url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  } catch {
    return false;
  }
  return true;
}

async function buildGroups(opts) {
  const query = opts.scope === "allWindows" ? {} : { currentWindow: true };
  const tabs = await chrome.tabs.query(query);

  const groupsMap = new Map();
  let considered = 0;

  for (const tab of tabs) {
    if (!tabEligible(tab, opts)) continue;
    considered++;

    const key = pickGroupKey(tab, opts);
    if (!groupsMap.has(key)) {
      const favicon = key.startsWith("fav:") ? key.slice(4) : null;
      const label = // new URL(tab.url).hostname;
        key.startsWith("fav:")
          ? ""
          : key.startsWith("orig:")
          ? new URL(tab.url).origin
          : "";
      groupsMap.set(key, {
        key,
        favicon,
        label,
        items: []
      });
    }
    groupsMap.get(key).items.push({
      title: tab.title || tab.url,
      url: tab.url,
      tabId: tab.id,
      windowId: tab.windowId
    });
  }

  const groups = Array.from(groupsMap.values())
    .sort((a, b) => b.items.length - a.items.length);

  return {
    createdAt: new Date().toISOString(),
    totalTabsConsidered: considered,
    groupCount: groups.length,
    groups
  };
}

async function openSummaryPage(payload, opts) {
  const token = `g_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await chrome.storage.session.set({ [token]: payload });

  const summaryUrl = chrome.runtime.getURL("summary.html") + `#${token}`;
  const summaryTab = await chrome.tabs.create({ url: summaryUrl, active: true });

  if (opts.closeOriginals) {
    const idsToClose = payload.groups.flatMap(g => g.items.map(it => it.tabId))
      .filter(id => id !== summaryTab.id);
    if (idsToClose.length) {
      // Close originals after a tick to ensure summary is ready
      setTimeout(() => chrome.tabs.remove(idsToClose), 150);
    }
  }
}

async function groupNow() {
  const opts = await getOptions();
  const payload = await buildGroups(opts);
  await openSummaryPage(payload, opts);
}

// Click the toolbar button to run
chrome.action.onClicked.addListener(() => {
  groupNow().catch(err => console.error("Grouping failed:", err));
});

// Optional: expose a message so summary/options can trigger grouping if needed later
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "GROUP_NOW") {
    groupNow().then(() => sendResponse({ ok: true })).catch(e => sendResponse({ ok: false, error: String(e) }));
    return true; // async response
  }
});
