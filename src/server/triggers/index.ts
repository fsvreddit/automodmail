import { DevvitRouteDefinition, DevvitRouteType } from "devvit-routes-helper";
import { onModMail } from "./onModMail.js";
import { onCommentDelete } from "./onCommentDelete.js";
import { onPostDelete } from "./onPostDelete.js";
import { onAppInstall } from "./onAppInstall.js";
import { onAppUpgrade } from "./onAppUpgrade.js";

export const triggerRoutes: DevvitRouteDefinition = [
    {
        type: DevvitRouteType.Trigger,
        triggerType: "onModMail",
        path: "/internal/triggers/modmail",
        handler: onModMail,
    },
    {
        type: DevvitRouteType.Trigger,
        triggerType: "onCommentDelete",
        path: "/internal/triggers/comment-delete",
        handler: onCommentDelete,
    },
    {
        type: DevvitRouteType.Trigger,
        triggerType: "onPostDelete",
        path: "/internal/triggers/post-delete",
        handler: onPostDelete,
    },
    {
        type: DevvitRouteType.Trigger,
        triggerType: "onAppInstall",
        path: "/internal/triggers/app-install",
        handler: onAppInstall,
    },
    {
        type: DevvitRouteType.Trigger,
        triggerType: "onAppUpgrade",
        path: "/internal/triggers/app-upgrade",
        handler: onAppUpgrade,
    },
];
