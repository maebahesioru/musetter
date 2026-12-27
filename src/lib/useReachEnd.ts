import { useEffect, useRef } from "react";

export const useReachEnd = (reach: () => void) => {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => e?.isIntersecting && reach(), {
      threshold: 0.1,
    });
    if (end.current) seen.observe(end.current);
    return () => seen.disconnect();
  });
  return end;
};
