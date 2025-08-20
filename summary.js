// Reads the grouping payload from session storage and renders it.
// Also provides per-group and global actions.

function getToken() {
    return (location.hash || "").replace(/^#/, "");
}

async function loadPayload(token) {
    if (!token) throw new Error("Missing token in URL hash.");
    const obj = await chrome.storage.session.get(token);
    const payload = obj[token];
    if (!payload) throw new Error("Grouping data not found (storage may have been cleared).");
    return payload;
}

function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
        if (k === "class") node.className = v;
        else if (k === "dataset") Object.assign(node.dataset, v);
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v);
    });
    for (const ch of children) {
        if (ch == null) continue;
        node.append(ch.nodeType ? ch : document.createTextNode(ch));
    }
    return node;
}

function faviconNode(favicon, label) {
    if (favicon) {
        const img = new Image();
        img.src = favicon;
        img.className = "icon";
        img.referrerPolicy = "no-referrer";
        img.alt = " ";
        return img;
    }
    return el("div", { class: "icon" }, (label && label[0] || "•").toUpperCase());
}

function markCleaned(card) {
    if (!card) return;
    card.classList.add("cleaned");
    card.querySelectorAll("button").forEach(b => (b.disabled = true));
}

function render(payload) {
    const meta = document.getElementById("meta");
    meta.textContent = `${payload.groupCount} groups • ${payload.totalTabsConsidered} tabs`;

    const mount = document.getElementById("groups");
    mount.innerHTML = "";

    for (const group of payload.groups) {
        const count = group.items.length;
        const header = el(
            "div",
            { class: "group-header" },
            faviconNode(group.favicon, group.label),
            el("div", { class: "group-title", title: group.label }, group.label),
            el("div", { class: "muted" }, `${count} tab${count === 1 ? "" : "s"}`)
        );

        const body = el("div", { class: "group-body" });
        for (const item of group.items) {
            const u = new URL(item.url);
            body.appendChild(
                el(
                    "a",
                    { class: "link", href: item.url, target: "_blank", rel: "noreferrer" },
                    el("div", { class: "title", title: item.title }, item.title),
                    el("div", { class: "url", title: u.href }, u.host)
                )
            );
        }

        const actions = el(
            "div",
            { class: "group-actions" },
            el("button", {
                onclick: async (ev) => {
                    // Capture the card immediately; don't rely on ev after awaits
                    const card =
                        (ev.currentTarget && ev.currentTarget.closest && ev.currentTarget.closest(".group")) ||
                        (ev.target && ev.target.closest && ev.target.closest(".group")) ||
                        null;

                    // Close originals that still exist
                    const ids = group.items.map(i => i.tabId).filter(id => typeof id === "number");
                    if (ids.length) {
                        try { await chrome.tabs.remove(ids); } catch { }
                    }
                    markCleaned(card);
                }
            }, "Close Group Originals"),
            el("button", {
                onclick: async (ev) => {
                    // Capture the card immediately; don't rely on ev after awaits
                    const card =
                        (ev.currentTarget && ev.currentTarget.closest && ev.currentTarget.closest(".group")) ||
                        (ev.target && ev.target.closest && ev.target.closest(".group")) ||
                        null;

                    // Open the group's URLs in a brand new window
                    const urls = group.items.map(i => i.url);
                    try {
                        await chrome.windows.create({ url: urls, focused: true });
                    } catch (e) {
                        console.error("Window create failed:", e);
                        return; // don't gray out if nothing happened
                    }
                    // After opening, remove originals
                    const ids = group.items.map(i => i.tabId).filter(id => typeof id === "number");
                    if (ids.length) {
                        try { await chrome.tabs.remove(ids); } catch { }
                    }
                    markCleaned(card);
                }
            }, "Open Group in New Window")
        );

        const card = el("div", { class: "group" }, header, body, actions);
        mount.appendChild(card);
    }

    // Global actions
    document.getElementById("btn-close-all").onclick = async () => {
        const ids = payload.groups.flatMap(g => g.items.map(i => i.tabId)).filter(id => typeof id === "number");
        if (ids.length) {
            try { await chrome.tabs.remove(ids); } catch { }
        }
    };

    document.getElementById("btn-open-all").onclick = async () => {
        for (const g of payload.groups) {
            for (const item of g.items) {
                await chrome.tabs.create({ url: item.url, active: false });
            }
        }
    };
}

(async function init() {
    try {
        const token = getToken();
        const payload = await loadPayload(token);
        render(payload);
    } catch (e) {
        const mount = document.getElementById("groups");
        mount.innerHTML = `<div class="muted">Error: ${String(e)}</div>`;
    }
})();
