"use client";

import { Megaphone, ExternalLink } from "lucide-react";
import { Ad } from "./types";

interface AdCardProps {
    ad: Ad;
}

export function AdCard({ ad }: AdCardProps) {
    const handleClick = async () => {
        try {
            await fetch(`/api/ads/${ad.id}/click`, { method: "POST" });
        } catch { /* ignore */ }
    };

    const isVideo = ad.image_url && (ad.image_url.includes(".mp4") || ad.image_url.includes(".webm") || ad.image_url.includes(".mov"));

    return (
        <article className="px-4 py-3 border-b border-border bg-secondary/10">
            <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground">
                <Megaphone className="h-3 w-3" />
                <span>広告</span>
            </div>
            <div className="flex gap-3">
                <img
                    src={ad.avatar_url || "/default-avatar.png"}
                    alt={ad.display_name}
                    className="h-10 w-10 rounded-full object-cover flex-shrink-0"
                />
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1 mb-1">
                        <span className="font-bold text-foreground">{ad.display_name}</span>
                        <span className="text-muted-foreground">@{ad.username}</span>
                    </div>
                    <p className="text-[15px] text-foreground whitespace-pre-wrap mb-2">{ad.content}</p>
                    {ad.image_url && (
                        isVideo ? (
                            <video src={ad.image_url} controls className="rounded-xl max-h-80 w-full object-contain bg-black mb-2" />
                        ) : (
                            <img src={ad.image_url} alt="" className="rounded-xl max-h-80 w-full object-cover mb-2" />
                        )
                    )}
                    {ad.link_url && (
                        <a
                            href={ad.link_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={handleClick}
                            className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-[#1d9bf0] text-white text-sm font-bold hover:bg-[#1a8cd8] transition-colors"
                        >
                            <ExternalLink className="h-4 w-4" />
                            詳細を見る
                        </a>
                    )}
                </div>
            </div>
        </article>
    );
}
