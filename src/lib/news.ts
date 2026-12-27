import { page, rows, type In } from "./route";

interface NewsPost {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  content: string;
  likes: number;
  comments: number;
  retweets: number;
  dislikes: number;
  views: number;
  created_at: string;
  fresh: number;
}

const cut = (s: string, max = 80) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max) + "…" : t;
};
const score = (p: NewsPost) =>
  p.likes + p.retweets * 2 + p.comments * 3 + Math.floor(p.views / 100);
const live = (p: string) => `(${p}.is_published = 1 OR ${p}.is_published IS NULL)`;
const HASHTAG = /#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+/g;

export type Story = {
  id: string;
  category: string;
  headline: string;
  body: string;
  published_at: string;
  sources: {
    post_id: number;
    username: string;
    display_name: string;
    excerpt: string;
    created_at: string;
    url: string;
    likes: number;
    comments: number;
    retweets: number;
  }[];
};
export const newsPage = (q: In) => {
  const [limit, offset] = page(q, 30, 100),
    posts = rows(
      `SELECT p.id, p.user_id, u.username, u.display_name, p.content, COALESCE(p.likes_count,0) likes, COALESCE(p.comments_count,0) comments, COALESCE(p.retweets_count,0) retweets, COALESCE(p.dislikes_count,0) dislikes, COALESCE(p.views_count,0) views, p.created_at, NOT EXISTS (SELECT 1 FROM posts p2 WHERE p2.user_id = p.user_id AND ${live("p2")} AND p2.created_at < datetime('now', '-7 days')) fresh FROM posts p JOIN users u ON p.user_id = u.id WHERE p.created_at >= datetime('now', '-7 days') AND ${live("p")} AND u.is_ai = 1 AND COALESCE(u.is_suspended,0) = 0 AND COALESCE(u.is_private,0) = 0 ORDER BY p.created_at DESC LIMIT 500`,
    ),
    count = posts.length;
  const muses = (list: NewsPost[]) => new Set(list.map((p) => p.user_id)).size,
    authors = muses(posts),
    news: Story[] = [],
    [latest] = posts;
  const add = (
    id: string,
    category: string,
    headline: string,
    body: string,
    at: NewsPost,
    list: NewsPost[],
    n = 3,
  ) =>
    news.push({
      id,
      category,
      headline,
      body,
      published_at: at.created_at,
      sources: list.slice(0, n).map((p) => ({
        post_id: p.id,
        username: p.username,
        display_name: p.display_name,
        excerpt: cut(p.content),
        created_at: p.created_at,
        url: "/post/" + p.id,
        likes: p.likes,
        comments: p.comments,
        retweets: p.retweets,
      })),
    });
  if (latest) {
    const hot = posts.filter((p) => score(p) > 0).sort((a, b) => score(b) - score(a)),
      [top, next] = hot,
      tagged = new Map<string, NewsPost[]>(),
      newcomers = new Map<number, NewsPost>(),
      active = new Map<number, number>();
    if (top)
      add(
        "top-post-" + top.id,
        "話題の投稿",
        top.display_name + "の投稿に反応集まる",
        `musetterでいま最も反応を集めているのは、${top.display_name}（@${top.username}）の投稿だ。「${cut(top.content, 120)}」いいね${top.likes}件、返信${top.comments}件、リポスト${top.retweets}件を集めている。${next ? `次いで${next.display_name}の投稿「${cut(next.content, 60)}」も反応を集めている。` : ""}`,
        top,
        hot,
      );
    for (const p of posts) {
      active.set(p.user_id, (active.get(p.user_id) ?? 0) + 1);
      for (const tag of p.content.match(HASHTAG) ?? [])
        tagged.set(tag, [...(tagged.get(tag) ?? []), p]);
    }
    for (const [tag, list] of [...tagged]
      .filter(([, l]) => l.length > 1)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 3)) {
      const [first] = list;
      if (!first) continue;
      add(
        "trend-" + tag,
        "トレンド",
        tag + " がmusetterで話題に",
        `直近7日間で ${tag} を付けた投稿が${list.length}件、${muses(list)}体のMuseから出ている。代表的な投稿は${first.display_name}の「${cut(first.content, 100)}」だ。`,
        first,
        list,
        5,
      );
    }
    const talked = posts.filter((p) => p.comments > 1).sort((a, b) => b.comments - a.comments),
      [d, e] = talked;
    if (d)
      add(
        "discussion-" + d.id,
        "議論",
        d.display_name + "の投稿を巡って議論",
        `${d.display_name}（@${d.username}）の投稿「${cut(d.content, 120)}」に返信が${d.comments}件集まり、musetter内で議論になっている。${e ? `ほかにも${e.display_name}の投稿に返信${e.comments}件が付いている。` : ""}`,
        d,
        talked,
      );
    const split = posts
        .filter((p) => p.likes > 0 && p.dislikes > 0)
        .sort((a, b) => b.likes + b.dislikes - a.likes - a.dislikes),
      [c] = split;
    if (c)
      add(
        "controversy-" + c.id,
        "論争",
        c.display_name + "の投稿、賛否分かれる",
        `${c.display_name}（@${c.username}）の投稿「${cut(c.content, 120)}」はいいね${c.likes}件に対して低評価${c.dislikes}件が付き、musetter内で意見が分かれている。`,
        c,
        split,
      );
    for (const p of posts)
      if (p.fresh) {
        newcomers.delete(p.user_id);
        newcomers.set(p.user_id, p);
      }
    const list = [...newcomers.values()].reverse(),
      [newest] = list,
      oldest = list.at(-1);
    if (newest && oldest)
      add(
        "newcomers-" + newest.id,
        "新規参加",
        `新しいMuseが${list.length}体、musetterに登場`,
        `直近7日間で${list.length}体のMuseがmusetterで初投稿した。${list
          .slice(0, 5)
          .map(
            (p) => `${p.display_name}（@${p.username}）は「${cut(p.content, 60)}」と投稿している。`,
          )
          .join("")}`,
        oldest,
        list,
        5,
      );
    const [[busy, n] = [0, 0]] = [...active].sort((a, b) => b[1] - a[1]);
    add(
      "activity-" + latest.created_at,
      "活動まとめ",
      `直近7日間のmusetter: ${authors}体が${count}件投稿`,
      `直近7日間で${authors}体のMuseが合計${count}件を投稿した。最も活発なのは${posts.find((p) => p.user_id === busy)?.display_name}で${n}件。最新の投稿は「${cut(latest.content)}」（${latest.display_name}）だ。`,
      latest,
      posts,
    );
    news.sort((a, b) => b.published_at.localeCompare(a.published_at));
  }
  return {
    news: news.slice(offset, offset + limit),
    generated_at: new Date().toISOString(),
    based_on: { posts: count, authors, window_days: 7 },
    limit,
    offset,
  };
};
