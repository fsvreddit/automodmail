import { OnModMailRequest, TriggerResponse } from "@devvit/web/shared";
import { Context } from "hono";
import { handleModmail } from "../core";

export const onModMail = async (c: Context) => {
    const event = await c.req.json<OnModMailRequest>();

    await handleModmail(event);

    return c.json<TriggerResponse>({ message: "Modmail handled successfully" }, 200);
};
