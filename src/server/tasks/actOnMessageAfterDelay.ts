import { TaskRequest, TaskResponse } from "@devvit/web/server";
import { hasEventBeenHandled } from "@fsvreddit/fsv-devvit-web-helpers";
import { addMinutes } from "date-fns";
import { Context } from "hono";
import { actOnRule, ModmailAction } from "../core";

export type ActOnMessageAfterDelayJobData = {
    jobGuid: string;
    action: string;
};

export const actOnMessageAfterDelayJob = async (c: Context) => {
    const event = await c.req.json<TaskRequest<ActOnMessageAfterDelayJobData>>();

    const jobGuid = event.data.jobGuid;
    if (await hasEventBeenHandled(`job:${jobGuid}`, { expiration: addMinutes(new Date(), 5) })) {
        console.warn(`Send message job already handled, quitting. jobGuid: ${jobGuid}`);
        return c.json<TaskResponse>({ message: `Send message job already handled, quitting. jobGuid: ${jobGuid}` }, 200);
    }

    const action = JSON.parse(event.data.action) as ModmailAction;
    await actOnRule(action);

    return c.json<TaskResponse>({ message: `Acted on message with jobGuid: ${jobGuid}` }, 200);
};
