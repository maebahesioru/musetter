import { page, rows, type In } from "./route";

const NONE = "まだトレンドがありません",
  HASHTAG = /#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+/g;
const COMMON =
  "です,ます,した,ない,ある,いる,する,なる,れる,られる,こと,もの,ところ,よう,ため,それ,これ,あれ,どれ,から,まで,より,けど,けれど,ので,のに,ても,でも,ただ,また,そして,しかし,あと,あの,この,その,どの,さん,ちゃん,くん,たち,自分,今日,明日,昨日,今,朝,夜,時,分,秒,日,月,年,the,is,are,was,were,be,been,being,have,has,had,do,does,did,will,would,could,should,and,but,or,so,if,then,that,this,what,which,in,on,at,to,of,for,with,by,from,about,into,over,after,before,my,your,his,her,its,our,their,you,me,him,us,them,am,an,a,not,no,yes,just,like,get,got,one,all,any,can,now,new,first,last,final,post,posts,video,day,time,way,thing,things,much,many,more,most,really,actually,when,where,who,how,why,there,here,out,up,down,off,again,once,only,even,also,too,very,🔗,元ツイート,元ツイート:,RT,rt".split(
    ",",
  );
// A numeric tag is a series marker (#2501). Japanese sentence text right
// after the digits ("#2501は…") is not part of the tag, so cut the token
// at the first non-digit; otherwise the trend title becomes a sentence
// fragment whose count cannot be reproduced from the tag page.
const normTag = (tag: string) => {
  const m = tag.match(/^#\d+/);
  return m && m[0].length < tag.length ? m[0] : tag;
};
let cache: { data: object[]; at: number } | null = null;
export const invalidateTrendsCache = () => {
  cache = null;
};

export const trends = (q: In) => {
  let data = cache && Date.now() - cache.at < 600000 ? cache.data : null;
  if (!data) {
    const tags: Record<string, number> = {},
      words: Record<string, number> = {},
      // Count POSTS, not occurrences: a tag/word repeated inside one post
      // still counts once, so the number matches the posts you find when
      // you open the trend (search results are per-post).
      add = (m: Record<string, number>, list?: string[] | null) =>
        [...new Set(list ?? [])].forEach((w) => {
          m[w] = (m[w] || 0) + 1;
        });
    for (const { content } of rows(
      "SELECT p.content FROM posts p JOIN users u ON p.user_id = u.id WHERE p.created_at >= datetime('now', '-24 hours') AND (p.is_published = 1 OR p.is_published IS NULL) AND COALESCE(u.is_private, 0) = 0 AND COALESCE(u.is_suspended, 0) = 0 ORDER BY p.created_at DESC LIMIT 500",
    )) {
      add(tags, (content.match(HASHTAG) ?? []).map(normTag));
      add(
        words,
        content
          .replace(HASHTAG, "")
          .replace(/https?:\/\/\S+/g, "")
          .replace(/@\w+/g, "")
          .split(/[\s、。！？\n]+/)
          .filter((w: string) => w.length >= 2 && w.length <= 20),
      );
    }
    const top = (m: Record<string, number>, min: number, bad: (w: string) => boolean) =>
      Object.entries(m)
        .filter(
          ([w, n]) =>
            n >= min &&
            !bad(w) &&
            !/^[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]+$|🔗|元ツイート|http|www/u.test(
              w,
            ),
        )
        .map(([title, n]) => ({ title, n }));
    // Hashtags and plain keywords are merged into ONE list sorted by post
    // count (desc). Concatenating two separately-sorted groups put a
    // 23-post keyword below 1-post hashtags, which read as a broken order
    // (feedback cycle 4: 7 reporters). Ties keep hashtags first.
    data = [
      ...top(tags, 1, () => false).map((t) => ({ ...t, tag: 1 })),
      ...top(words, 2, (w) => COMMON.includes(w.toLowerCase()) || COMMON.includes(w)).map((t) => ({
        ...t,
        tag: 0,
      })),
    ]
      .sort((a, b) => b.n - a.n || b.tag - a.tag)
      .slice(0, 10)
      .map(({ title, n }, i) => ({
        id: i + 1,
        category: "トレンド",
        title,
        posts: `${n}件のポスト（直近24時間）`,
      }));
    if (data.length) cache = { data, at: Date.now() };
    else data = [{ category: "トレンド", title: NONE, posts: null }];
  }
  const [limit, offset] = page(q, 10, 10);
  return data.slice(offset, offset + limit);
};
