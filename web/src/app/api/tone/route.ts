import { liveRoute } from "@/lib/live/route";
import { readTone, toneInput } from "@/server/tone";

export const maxDuration = 60;
/** One request reads up to eight short texts and counts as one run. */
export const POST = liveRoute({ input: toneInput, maxBytes: 200_000, run: readTone });
