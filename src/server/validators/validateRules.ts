import { context, scheduler } from "@devvit/web/server";
import { SettingsValidationRequest, SettingsValidationResponse } from "@devvit/web/shared";
import { addSeconds } from "date-fns";
import type { Context } from "hono";
import { parseRules, SchedulerJob } from "../core";
import { SaveRulesToWikiPageJobData } from "../tasks";

export const handleValidateRules = async (c: Context) => {
    const { value } = await c.req.json<SettingsValidationRequest<string>>();

    try {
        parseRules(value);

        await scheduler.runJob<SaveRulesToWikiPageJobData>({
            name: SchedulerJob.SaveRulesToWikiPage,
            runAt: addSeconds(new Date(), 5),
            data: {
                jobGuid: crypto.randomUUID(),
                userId: context.userId,
            },
        });
    } catch (error) {
        if (error instanceof Error) {
            return c.json<SettingsValidationResponse>({
                success: false,
                error: `Error parsing rules: ${error.message}`,
            });
        } else {
            return c.json<SettingsValidationResponse>({
                success: false,
                error: "Error parsing rules",
            });
        }
    }

    return c.json<SettingsValidationResponse>({ success: true }, 200);
};
