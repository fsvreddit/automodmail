import { DevvitRouteDefinition, DevvitRouteType } from "devvit-routes-helper";
import { SchedulerJob } from "../core/constants.js";
import { actOnMessageAfterDelayJob } from "./actOnMessageAfterDelay.js";
import { saveRulesToWikiPageJob } from "./saveRuleToWikiPage.js";
import { handleUpgradeNotifier } from "@fsvreddit/fsv-devvit-web-helpers";

export type { ActOnMessageAfterDelayJobData } from "./actOnMessageAfterDelay.js";
export type { SaveRulesToWikiPageJobData } from "./saveRuleToWikiPage.js";

export const taskRoutes: DevvitRouteDefinition = [
    {
        type: DevvitRouteType.Task,
        jobName: SchedulerJob.ActOnMessageAfterDelay,
        path: "/internal/tasks/act-on-message-after-delay",
        handler: actOnMessageAfterDelayJob,
    },
    {
        type: DevvitRouteType.Task,
        jobName: SchedulerJob.SaveRulesToWikiPage,
        path: "/internal/tasks/save-rules-to-wiki-page",
        handler: saveRulesToWikiPageJob,
    },
    {
        type: DevvitRouteType.Task,
        jobName: SchedulerJob.UpgradeNotifier,
        path: "/internal/tasks/upgrade-notifier",
        handler: handleUpgradeNotifier,
    },
];
