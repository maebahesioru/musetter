import { NextRequest } from "next/server";

import { apiError, csrf, getDb, guard, me } from "@/lib/open";
import { handleUpload } from "@/lib/uploadCore";

export const POST = (r: NextRequest) =>
  guard(async () => {
    await getDb();
    csrf(r);
    return handleUpload(r, (await me(r)).userId);
  }, apiError);
