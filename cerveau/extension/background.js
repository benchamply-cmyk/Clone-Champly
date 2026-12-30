import { api, cleanUrl } from "./api.js";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "retenir", title: "Retenir dans Ben Le Clone", contexts: ["selection"] });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let badge = "OK";
  try {
    await api("POST", "/api/memoires", {
      contenu: info.selectionText.slice(0, 8000),
      titre: (tab?.title ?? "").slice(0, 200),
      type: "source",
      source_url: cleanUrl(info.pageUrl),
    });
  } catch (err) {
    console.error(err);
    badge = "!";
  }
  await chrome.action.setBadgeText({ text: badge });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 3000);
});
