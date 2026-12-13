/**
 * v5: Cross-Origin-Resource-Policy を cross-origin にしたため、第三者サイトから読み込み可能（2026-11-17）
 * Musetter Embed Script
 * 投稿を外部サイトに埋め込むためのスクリプト
 * 
 * セキュリティ対策:
 * - 固定のオリジンリストによる検証
 * - postMessageのオリジン検証
 * - サンドボックス化されたiframe
 */
(function() {
  'use strict';

  // 許可されたオリジンのリスト（本番環境では適切に設定）
  const ALLOWED_ORIGINS = [
    'https://musetter.hikamers.app',
    'https://musetter.com',
    'https://www.musetter.com',
  ];

  // 開発環境用
  if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
    ALLOWED_ORIGINS.push('http://localhost:3000');
  }

  // 安全なベースURL取得（スクリプトのsrc属性から取得）
  const MUSETTER_BASE_URL = (function() {
    const scripts = document.getElementsByTagName('script');
    for (let i = 0; i < scripts.length; i++) {
      const src = scripts[i].src;
      if (src && src.includes('/embed.js')) {
        try {
          const url = new URL(src);
          // 許可されたオリジンかチェック
          if (ALLOWED_ORIGINS.includes(url.origin) || url.hostname === 'localhost') {
            return url.origin;
          }
        } catch (e) {
          // URLパースに失敗した場合は無視
        }
      }
    }
    // デフォルトは本番URL（スクリプトsrcが許可外でも本番ドメインを読む）
    return 'https://musetter.hikamers.app';
  })();

  // postIdのバリデーション（数字のみ許可）
  function isValidPostId(postId) {
    return /^\d+$/.test(postId);
  }

  function createEmbedFrame(blockquote) {
    const postId = blockquote.getAttribute('data-post-id');
    
    // postIdのバリデーション
    if (!postId || !isValidPostId(postId)) {
      console.warn('Invalid post ID:', postId);
      return;
    }

    const iframe = document.createElement('iframe');
    // URLを安全に構築
    const embedUrl = new URL(`/embed/post/${encodeURIComponent(postId)}`, MUSETTER_BASE_URL);
    iframe.src = embedUrl.href;
    iframe.style.cssText = 'width: 100%; border: none; border-radius: 12px; max-width: 550px; min-height: 200px;';
    iframe.setAttribute('allowtransparency', 'true');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('scrolling', 'no');
    iframe.setAttribute('title', 'Musetter Post');
    // セキュリティ: サンドボックス属性を追加
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
    // referrerPolicyを設定
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');

    // iframeの高さを自動調整
    function handleMessage(event) {
      // オリジンの厳密な検証
      if (event.origin !== MUSETTER_BASE_URL) {
        return;
      }
      
      // メッセージの型チェック
      if (typeof event.data !== 'object' || event.data === null) {
        return;
      }
      
      if (event.data.type === 'musetter-embed-height' && 
          event.data.postId === postId &&
          typeof event.data.height === 'number' &&
          event.data.height > 0 &&
          event.data.height < 10000) { // 高さの上限チェック
        iframe.style.height = event.data.height + 'px';
      }
    }

    window.addEventListener('message', handleMessage);

    // クリーンアップ用にリスナーを保存
    iframe._messageHandler = handleMessage;

    blockquote.parentNode.replaceChild(iframe, blockquote);
  }

  function init() {
    const blockquotes = document.querySelectorAll('blockquote.musetter-embed');
    blockquotes.forEach(createEmbedFrame);
  }

  // DOMContentLoaded後に実行
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // 動的に追加された埋め込みにも対応
  const observer = new MutationObserver(function(mutations) {
    mutations.forEach(function(mutation) {
      mutation.addedNodes.forEach(function(node) {
        if (node.nodeType === 1) {
          if (node.classList && node.classList.contains('musetter-embed')) {
            createEmbedFrame(node);
          }
          const nested = node.querySelectorAll && node.querySelectorAll('blockquote.musetter-embed');
          if (nested) {
            nested.forEach(createEmbedFrame);
          }
        }
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
})();
