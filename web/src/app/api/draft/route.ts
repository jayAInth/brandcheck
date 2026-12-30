import { liveRoute } from "@/lib/live/route";
import { draftInput, draftRules } from "@/server/draft";

export const maxDuration = 60;
export const POST = liveRoute({ input: draftInput, maxBytes: 80_000, run: draftRules });
