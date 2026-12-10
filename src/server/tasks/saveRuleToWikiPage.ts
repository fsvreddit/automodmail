import { context, reddit, TaskRequest, TaskResponse, User, WikiPage } from "@devvit/web/server";
import { T2 } from "@devvit/web/shared";
import { hasEventBeenHandled } from "@fsvreddit/fsv-devvit-web-helpers";
import { addMinutes } from "date-fns";
import { Context } from "hono";
import { getAllSettings } from "../core";

export type SaveRulesToWikiPageJobData = {
    jobGuid: string;
    userId?: T2;
};

export const saveRulesToWikiPageJob = async (c: Context) => {
    const event = await c.req.json<TaskRequest<SaveRulesToWikiPageJobData>>();

    const jobGuid = event.data.jobGuid;
    if (await hasEventBeenHandled(`job:${jobGuid}`, { expiration: addMinutes(new Date(), 5) })) {
        console.warn(`Save rules to wiki page job already handled, quitting. jobGuid: ${jobGuid}`);
        return c.json<TaskResponse>({ message: `Save rules to wiki page job already handled, quitting. jobGuid: ${jobGuid}` }, 200);
    }

    const settings = await getAllSettings();
    const currentRules = settings.rules;
    if (!currentRules || !settings.backupToWikiPage) {
        return c.json<TaskResponse>({ message: `No rules to save or backup to wiki page is disabled.` }, 200);
    }

    const wikiPageName = "automodmailrules";

    let wikiPage: WikiPage | undefined;
    try {
        wikiPage = await reddit.getWikiPage(context.subredditName, wikiPageName);
    } catch {
        //
    }

    if (wikiPage?.content.trim() === currentRules.trim()) {
        // Rules haven't changed.
        return c.json<TaskResponse>({ message: `No changes to wiki page content.` }, 200);
    }

    let reason: string | undefined;
    if (event.data.userId) {
        let user: User | undefined;
        try {
            user = await reddit.getUserById(event.data.userId);
        } catch {
            //
        }

        if (user) {
            reason = `Rules updated by /u/${user.username}`;
        }
    }

    const wikiUpdateOptions = {
        content: currentRules,
        page: wikiPageName,
        subredditName: context.subredditName,
        reason,
    };

    if (wikiPage) {
        await reddit.updateWikiPage(wikiUpdateOptions);
    } else {
        await reddit.createWikiPage(wikiUpdateOptions);
        await reddit.updateWikiPageSettings({
            listed: true,
            page: wikiPageName,
            // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
            permLevel: 2, // MODS_ONLY
            subredditName: context.subredditName,
        });
    }

    return c.json<TaskResponse>({ message: `Save rules to wiki page successfully handled with jobGuid: ${jobGuid}` }, 200);
};
