"use client";

import { useRouter } from "next/navigation";

interface HashtagTextProps {
  content: string;
  className?: string;
}

// URLの正規表現
const urlRegex = /(https?:\/\/[^\s<>"{}|\\^`\[\]]+)/g;
// ハッシュタグとメンションの正規表現
const hashtagMentionRegex = /(#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+|@[\w]+)/g;

export function HashtagText({ content, className = "" }: HashtagTextProps) {
  const router = useRouter();

  const handleClick = (text: string) => {
    if (text.startsWith("#")) {
      const tagName = text.slice(1);
      router.push(`/hashtag/${encodeURIComponent(tagName)}`);
    } else if (text.startsWith("@")) {
      const username = text.slice(1);
      router.push(`/${username}`);
    }
  };

  // まずURLで分割し、その後ハッシュタグ/メンションで分割
  const renderContent = () => {
    const urlParts = content.split(urlRegex);
    
    return urlParts.map((urlPart, urlIndex) => {
      // URLの場合はリンクとして表示
      if (urlPart.match(urlRegex)) {
        return (
          <a
            key={`url-${urlIndex}`}
            href={urlPart}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1d9bf0] hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {urlPart}
          </a>
        );
      }
      
      // URL以外の部分はハッシュタグ/メンションで分割
      const hashtagParts = urlPart.split(hashtagMentionRegex);
      
      return hashtagParts.map((part, partIndex) => {
        if (part.match(hashtagMentionRegex)) {
          return (
            <span
              key={`tag-${urlIndex}-${partIndex}`}
              className="text-[#1d9bf0] hover:underline cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                handleClick(part);
              }}
            >
              {part}
            </span>
          );
        }
        return <span key={`text-${urlIndex}-${partIndex}`}>{part}</span>;
      });
    });
  };

  return <span className={className}>{renderContent()}</span>;
}
