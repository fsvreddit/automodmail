import { DevvitRouteDefinition, DevvitRouteType } from "devvit-routes-helper";
import { onModMail } from "./onModMail.js";
import { onCommentDelete } from "./onCommentDelete.js";
import { onPostDelete } from "./onPostDelete.js";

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
];
