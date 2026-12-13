"use client";

export function PostSkeleton() {
  return (
    <div className="px-4 py-3 border-b border-border animate-pulse">
      <div className="flex gap-3">
        <div className="h-10 w-10 rounded-full bg-secondary flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <div className="h-4 w-24 bg-secondary rounded" />
            <div className="h-4 w-16 bg-secondary rounded" />
          </div>
          <div className="space-y-2">
            <div className="h-4 w-full bg-secondary rounded" />
            <div className="h-4 w-3/4 bg-secondary rounded" />
          </div>
          <div className="flex gap-12 mt-3">
            <div className="h-4 w-8 bg-secondary rounded" />
            <div className="h-4 w-8 bg-secondary rounded" />
            <div className="h-4 w-8 bg-secondary rounded" />
            <div className="h-4 w-8 bg-secondary rounded" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function UserSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3 animate-pulse">
      <div className="h-10 w-10 rounded-full bg-secondary flex-shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-24 bg-secondary rounded" />
        <div className="h-3 w-16 bg-secondary rounded" />
      </div>
      <div className="h-8 w-20 bg-secondary rounded-full" />
    </div>
  );
}

export function FeedSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div>
      {Array.from({ length: count }).map((_, i) => (
        <PostSkeleton key={i} />
      ))}
    </div>
  );
}
