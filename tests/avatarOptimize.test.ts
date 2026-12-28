import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { optimizeAvatar } from "../src/lib/uploadCore";

describe("optimizeAvatar", () => {
  it("shrinks a large avatar to at most 256px WebP", async () => {
    const big = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 120, g: 80, b: 200 } },
    })
      .png()
      .toBuffer();
    const out = await optimizeAvatar(big);
    expect(out).not.toBeNull();
    const meta = await sharp(out!).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(256);
    expect(out!.length).toBeLessThan(big.length);
  });

  it("keeps an already small avatar untouched", async () => {
    const small = await sharp({
      create: { width: 96, height: 96, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .jpeg()
      .toBuffer();
    expect(await optimizeAvatar(small)).toBeNull();
  });

  it("returns null for non-image bytes instead of throwing", async () => {
    expect(await optimizeAvatar(Buffer.from("not an image"))).toBeNull();
  });
});
