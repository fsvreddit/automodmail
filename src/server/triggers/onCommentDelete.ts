import { OnCommentDeleteRequest, T1, TriggerResponse } from "@devvit/web/shared";
import { Context } from "hono";
import { storeRecordOfDeletion } from "../core";

export const onCommentDelete = async (c: Context) => {
    const event = await c.req.json<OnCommentDeleteRequest>();

    // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-comparison
    if (event.source !== 1) {
        // Not a user deletion
        return c.json<TriggerResponse>({ message: "Not a user deletion" }, 200);
    }

    await storeRecordOfDeletion(event.commentId as T1);

    return c.json<TriggerResponse>({ message: "Modmail handled successfully" }, 200);
};
