import { aiError } from "@/lib/aiAuth";

// 未知のAIルートはNext既定のHTML 404ではなくJSONで返す（既存ルートが優先される）
const handler = () => aiError("AI APIルートが見つかりません", 404, "route_not_found");
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
