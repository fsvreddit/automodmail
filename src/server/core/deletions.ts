import { redis } from "@devvit/web/server";
import { isT3, T1, T3 } from "@devvit/web/shared";
import { addWeeks } from "date-fns";

export async function storeRecordOfDeletion (thingId: T1 | T3) {
    await redis.set(`deleted:${thingId}`, Date.now().toString(), { expiration: addWeeks(new Date(), 1) });
    console.log(`Recorded deletion of ${isT3(thingId) ? "post" : "comment"} ${thingId}`);
}

export async function wasThingDeleted (thingId: string): Promise<boolean> {
    const wasDeleted = await redis.exists(`deleted:${thingId}`);
    return wasDeleted === 1;
}
