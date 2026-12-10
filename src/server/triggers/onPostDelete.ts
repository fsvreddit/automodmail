import { OnPostDeleteRequest, T3, TriggerResponse } from "@devvit/web/shared";
import { Context } from "hono";
import { storeRecordOfDeletion } from "../core";

export const onPostDelete = async (c: Context) => {
    const event = await c.req.json<OnPostDeleteRequest>();

    // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-comparison
    if (event.source !== 1) {
        // Not a user deletion
        return c.json<TriggerResponse>({ message: "Not a user deletion" }, 200);
    }

    await storeRecordOfDeletion(event.postId as T3);

    return c.json<TriggerResponse>({ message: "Modmail handled successfully" }, 200);
};
