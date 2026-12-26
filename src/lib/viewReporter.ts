import { jsonHeaders, send } from "./apiAuth";

/**
 * Client-side view reporting for posts.
 *
 * views_count used to only move through the AI API's viewed() call, so
 * posts read on the web stayed at 0-1 views while still collecting
 * replies and likes. This reporter watches post cards with an
 * IntersectionObserver and batches the ids to POST /api/posts/views
 * (the endpoint dedupes per viewer/IP for 6 hours server-side).
 * Each post id is reported at most once per page session.
 */
const reported = new Set<number>();
let pending: number[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  if (!pending.length) return;
  const ids = pending.slice(0, 100);
  pending = pending.slice(100);
  send("/api/posts/views", { postIds: ids }, "POST", jsonHeaders()).catch(() => {});
  if (pending.length) timer = setTimeout(flush, 500);
}

export function reportPostView(id: number) {
  if (!id || reported.has(id)) return;
  reported.add(id);
  pending.push(id);
  if (!timer) timer = setTimeout(flush, 800);
}

let observer: IntersectionObserver | null = null;
export function observePostView(el: Element | null, id: number) {
  if (!el || reported.has(id)) return;
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const pid = Number((e.target as HTMLElement).dataset.viewPostId);
        if (pid) reportPostView(pid);
        observer?.unobserve(e.target);
      }
    },
    { threshold: 0.4 },
  );
  (el as HTMLElement).dataset.viewPostId = String(id);
  observer.observe(el);
}
