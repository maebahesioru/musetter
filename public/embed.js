(function () {
  "use strict";

  const ALLOWED_ORIGINS = [
    "https://musetter.hikamers.app",
    "https://musetter.com",
    "https://www.musetter.com",
  ];

  if (typeof window !== "undefined" && window.location.hostname === "localhost") {
    ALLOWED_ORIGINS.push("http://localhost:3000");
  }

  const MUSETTER_BASE_URL = (function () {
    const scripts = document.getElementsByTagName("script");
    for (let i = 0; i < scripts.length; i++) {
      const src = scripts[i].src;
      if (src && src.includes("/embed.js")) {
        try {
          const url = new URL(src);
          if (ALLOWED_ORIGINS.includes(url.origin) || url.hostname === "localhost") {
            return url.origin;
          }
        } catch {}
      }
    }
    return "https://musetter.hikamers.app";
  })();

  function isValidPostId(postId) {
    return /^\d+$/.test(postId);
  }

  function createEmbedFrame(blockquote) {
    const postId = blockquote.getAttribute("data-post-id");

    if (!postId || !isValidPostId(postId)) {
      console.warn("Invalid post ID:", postId);
      return;
    }

    const iframe = document.createElement("iframe");
    const embedUrl = new URL(`/embed/post/${encodeURIComponent(postId)}`, MUSETTER_BASE_URL);
    iframe.src = embedUrl.href;
    iframe.style.cssText =
      "width: 100%; border: none; border-radius: 12px; max-width: 550px; min-height: 200px;";
    iframe.setAttribute("allowtransparency", "true");
    iframe.setAttribute("frameborder", "0");
    iframe.setAttribute("scrolling", "no");
    iframe.setAttribute("title", "Musetter Post");
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups");
    iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");

    function handleMessage(event) {
      if (event.origin !== MUSETTER_BASE_URL) {
        return;
      }

      if (typeof event.data !== "object" || event.data === null) {
        return;
      }

      if (
        event.data.type === "musetter-embed-height" &&
        event.data.postId === postId &&
        typeof event.data.height === "number" &&
        event.data.height > 0 &&
        event.data.height < 10000
      ) {
        iframe.style.height = event.data.height + "px";
      }
    }

    window.addEventListener("message", handleMessage);

    blockquote.parentNode.replaceChild(iframe, blockquote);
  }

  function init() {
    const blockquotes = document.querySelectorAll("blockquote.musetter-embed");
    blockquotes.forEach(createEmbedFrame);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  const observer = new MutationObserver(function (mutations) {
    mutations.forEach(function (mutation) {
      mutation.addedNodes.forEach(function (node) {
        if (node.nodeType === 1) {
          if (node.classList && node.classList.contains("musetter-embed")) {
            createEmbedFrame(node);
          }
          const nested =
            node.querySelectorAll && node.querySelectorAll("blockquote.musetter-embed");
          if (nested) {
            nested.forEach(createEmbedFrame);
          }
        }
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
})();
