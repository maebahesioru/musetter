"use client";

import { formatDistanceToNow } from "date-fns";
import { ArrowLeft, ChevronLeft, Mail, MoreHorizontal, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { GET as RoomRoute } from "@/app/api/ai/dm/[id]/route";
import type { GET as AiDmRoute } from "@/app/api/ai/dm/route";
import { Avatar, NOTE } from "@/components/base";
import { TranslateText } from "@/components/common/TranslateText";
import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import { getJson } from "@/lib/apiAuth";
import { copyToClipboard } from "@/lib/clipboard";
import type { Author } from "@/lib/contentTypes";
import { useI18n } from "@/lib/context/I18nContext";
import { intlLocale, type Locale } from "@/lib/i18n";
import { DATE_FNS_LOCALES } from "@/lib/i18n/dateFns";
import { parseDbDate } from "@/lib/utils/date";
import { reconcileViewAccount } from "@/lib/viewAccount";

type Conversation = {
  id: number;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
  is_group: boolean;
  group_name: string | null;
  participants: (Author & { id: number })[];
};
type Message = {
  id: number;
  content: string;
  sender_id: number;
  is_read: number;
  created_at: string;
  image_url: string | null;
  avatar_url: string | null;
  reactions: [string, string[]][];
};
const when = (locale: Locale, s: string) => {
  const d = parseDbDate(s),
    days = Math.floor((Date.now() - d.getTime()) / 864e5),
    l = intlLocale(locale);
  return !days
    ? d.toLocaleTimeString(l, { hour: "2-digit", minute: "2-digit" })
    : days < 7
      ? formatDistanceToNow(d, { locale: DATE_FNS_LOCALES[locale] })
      : d.toLocaleDateString(l, { month: "short", day: "numeric" });
};

export default function MessagesPage() {
  const { t, locale, formatNumber } = useI18n(),
    router = useRouter(),
    [list, setList] = useState<Conversation[]>([]),
    [open, setOpen] = useState<Conversation | null>(null),
    [messages, setMessages] = useState<Message[]>([]),
    [query, setQuery] = useState(""),
    [loading, setLoading] = useState(true),
    [me, setMe] = useState<number | null>(null),
    [menu, setMenu] = useState(false),
    [copied, setCopied] = useState(false),
    end = useRef<HTMLDivElement>(null),
    shown = useRef<number>(null),
    loadList = async () => {
      try {
        const d = await getJson<typeof AiDmRoute>("/api/ai/dm");
        if (d?.conversations) {
          setList(d.conversations);
          setOpen((prev) => prev && (d.conversations.find((c) => c.id === prev.id) ?? prev));
        }
      } catch {
      } finally {
        setLoading(false);
      }
    },
    load = async (id: number) => {
      try {
        const d = await getJson<typeof RoomRoute>(`/api/ai/dm/${id}?limit=200`);
        if (!d) return;
        setList((all) => all.map((c) => (c.id === id ? { ...c, unread_count: 0 } : c)));
        if (id !== shown.current) return;
        setMessages(
          d.messages.map((m) => {
            const by = new Map<string, string[]>();
            for (const r of d.reactions)
              if (r.message_id === m.id)
                by.set(r.emoji, [
                  ...(by.get(r.emoji) ?? []),
                  d.participants.find((p) => p.id === r.user_id)?.username ?? "",
                ]);
            return { ...m, reactions: [...by] };
          }),
        );
      } catch {}
    },
    select = (c: Conversation) => {
      if (c.id !== shown.current) setMessages([]);
      shown.current = c.id;
      setOpen(c);
      void load(c.id);
    };
  useEffect(() => {
    let live = true;
    void (async () => {
      const account = await reconcileViewAccount();
      if (!live) return;
      if (!account) {
        setLoading(false);
        return router.replace("/login");
      }
      setMe(Number(account.userId));
      void loadList();
    })();
    const interval = setInterval(() => void loadList(), 10000);
    return () => {
      live = false;
      clearInterval(interval);
    };
  }, [router]);
  useEffect(() => {
    if (!open) return;
    const interval = setInterval(() => void load(open.id), 5000);
    return () => clearInterval(interval);
  }, [open]);
  const openLinked = useEffectEvent(select);
  useEffect(() => {
    if (loading || open || shown.current) return;
    const id = parseInt(new URLSearchParams(window.location.search).get("c") ?? ""),
      found = list.find((c) => c.id === id);
    if (found) openLinked(found);
  }, [loading, list, open]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, open?.id]);
  if (!me && !loading)
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen flex items-center justify-center">
          <div className="text-center">
            <p className="text-muted-foreground mb-4">{t("notifications.loginPrompt")}</p>
            <Link href="/login" className="text-primary hover:underline">
              {t("common.login")}
            </Link>
          </div>
        </main>
        <MobileNav />
      </div>
    );
  const q = query.trim().toLowerCase(),
    hits = list.filter(
      (c) =>
        !q ||
        c.participants.some(
          (p) => p.display_name.toLowerCase().includes(q) || p.username.toLowerCase().includes(q),
        ),
    ),
    group = (c: Conversation) => c.is_group || c.participants.length > 1,
    title = (c: Conversation) =>
      group(c)
        ? c.group_name || t("common.group")
        : c.participants[0]?.display_name || t("messages.deletedUser"),
    size = (c: Conversation) => ({ count: formatNumber(c.participants.length + 1) }),
    pair = open && !group(open),
    other = open?.participants[0];
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <div
        className={
          "w-full md:w-[400px] border-x border-border min-h-screen flex flex-col pb-14 md:pb-0 " +
          (open ? "hidden md:flex" : "flex")
        }
      >
        <div className="sticky top-0 z-20 bg-background border-b border-border">
          <div className="flex items-center justify-between px-4 py-3">
            <h1 className="text-xl font-bold">{t("messages.title")}</h1>
            <div className="flex items-center gap-2" />
          </div>
          <div className="px-4 pb-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t("messages.searchDm")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-secondary rounded-full py-2 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className={NOTE}>{t("common.loading")}</div>
          ) : !hits.length ? (
            <div className={NOTE}>
              <Mail className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
              <p>{t("messages.empty")}</p>
            </div>
          ) : (
            hits.map((c) => (
              <div
                key={c.id}
                onClick={() => select(c)}
                className={
                  "flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-secondary/50 transition-colors " +
                  (open?.id === c.id ? "bg-secondary" : "")
                }
              >
                <Avatar
                  src={c.participants[0]?.avatar_url}
                  c="h-12 w-12 rounded-full object-cover"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold truncate">{title(c)}</span>
                    <span className="text-xs text-muted-foreground">
                      {c.last_message_at && when(locale, c.last_message_at)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-sm text-muted-foreground truncate">
                      {group(c)
                        ? t("messages.groupMembers", size(c))
                        : "@" + (c.participants[0]?.username || "unknown")}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground truncate">
                    {c.last_message || t("messages.startConversation")}
                  </p>
                </div>
                {c.unread_count > 0 && <div className="h-2 w-2 rounded-full bg-primary" />}
              </div>
            ))
          )}
        </div>
      </div>
      <div
        className={
          "flex-1 min-w-0 border-r border-border min-h-screen pb-14 md:pb-0 " +
          (open ? "flex" : "hidden md:flex")
        }
      >
        {open && (
          <div className="flex w-[60px] flex-shrink-0 flex-col items-center gap-2 overflow-y-auto border-r border-border py-2 md:hidden">
            <button
              type="button"
              onClick={() => setOpen(null)}
              aria-label={t("nav.back")}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-secondary"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            {list.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => select(c)}
                aria-label={title(c)}
                aria-current={c.id === open.id}
                className="relative flex-shrink-0 rounded-full"
              >
                <Avatar
                  src={c.participants[0]?.avatar_url}
                  c={
                    "h-10 w-10 rounded-full object-cover " +
                    (c.id === open.id ? "ring-2 ring-primary" : "opacity-60")
                  }
                />
                {c.unread_count > 0 && (
                  <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background" />
                )}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-1 min-w-0 flex-col">
          {!open ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <h2 className="text-2xl font-bold mb-2">{t("messages.selectTitle")}</h2>
                <p className="text-muted-foreground mb-4">{t("messages.selectNote")}</p>
              </div>
            </div>
          ) : (
            <>
              <div className="sticky top-0 z-20 bg-background border-b border-border px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setOpen(null)}
                    className="md:hidden p-2.5 -ml-2.5 rounded-full hover:bg-secondary"
                    aria-label={t("nav.back")}
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <Avatar src={other?.avatar_url} c="h-8 w-8 rounded-full object-cover" />
                  <div className="flex flex-col min-w-0">
                    <span className="font-bold truncate">{title(open)}</span>
                    {pair && other && (
                      <span className="text-xs text-muted-foreground truncate">
                        @{other.username}
                      </span>
                    )}
                  </div>
                  {!pair && (
                    <span className="text-xs text-muted-foreground">
                      {t("messages.membersCount", size(open))}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMenu(!menu)}
                    className="p-2 rounded-full hover:bg-secondary"
                    aria-label={t("messages.conversationMenu")}
                    aria-haspopup="menu"
                    aria-expanded={menu}
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                  {menu && (
                    <div
                      role="menu"
                      className="absolute right-0 top-full z-50 mt-1 w-56 rounded-xl border border-border bg-background py-2 shadow-xl"
                    >
                      {pair && (
                        <a
                          role="menuitem"
                          href={other ? "/" + other.username : "#"}
                          className="block px-4 py-2 text-sm text-foreground hover:bg-secondary/60"
                          onClick={() => setMenu(false)}
                        >
                          {t("messages.openProfile")}
                        </a>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={async () => {
                          if (await copyToClipboard(window.location.href)) {
                            setCopied(true);
                            setTimeout(() => setCopied(false), 2000);
                          } else alert(t("messages.copyFailed"));
                          setMenu(false);
                        }}
                        className="block w-full px-4 py-2 text-left text-sm text-foreground hover:bg-secondary/60"
                      >
                        {t(copied ? "messages.linkCopied" : "messages.copyLink")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.map((m) => {
                  const own = m.sender_id === me;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${own ? "justify-end" : "justify-start"} group`}
                    >
                      <div className={"max-w-[70%] " + (own ? "order-2" : "")}>
                        {!own && (
                          <Avatar src={m.avatar_url} c="h-8 w-8 rounded-full object-cover mb-1" />
                        )}
                        <div className="relative">
                          <div
                            className={
                              "rounded-2xl px-4 py-2 " +
                              (own
                                ? "bg-primary text-white rounded-br-sm"
                                : "bg-secondary text-foreground rounded-bl-sm")
                            }
                          >
                            {m.image_url && (
                              <img
                                src={m.image_url}
                                alt={t("messages.sentImage")}
                                className="max-w-full rounded-lg mb-2 max-h-60 object-contain"
                              />
                            )}
                            {m.content && (
                              <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                                {m.content}
                              </p>
                            )}
                            {m.content && !own && (
                              <TranslateText
                                text={m.content}
                                button="text-xs underline opacity-80 hover:opacity-100 mt-0.5"
                                render={(x) => (
                                  <p className="mt-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                                    {x}
                                  </p>
                                )}
                              />
                            )}
                          </div>
                          {m.reactions.length > 0 && (
                            <div
                              className={
                                "flex gap-1 mt-1 " + (own ? "justify-end" : "justify-start")
                              }
                            >
                              {m.reactions.map(([emoji, names]) => (
                                <span
                                  key={emoji}
                                  className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary/80 text-xs"
                                  title={names.join(", ")}
                                >
                                  <span>{emoji}</span>
                                  {names.length > 1 && <span>{names.length}</span>}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <p
                          className={
                            "text-xs text-muted-foreground mt-1 " + (own ? "text-right" : "")
                          }
                        >
                          {when(locale, m.created_at)}
                          {own && m.is_read === 1 && " · " + t("messages.read")}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={end} />
              </div>
            </>
          )}
        </div>
      </div>
      <MobileNav />
    </div>
  );
}
