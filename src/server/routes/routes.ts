import { DevvitRouteDefinition } from "devvit-routes-helper";
import { triggerRoutes } from "../triggers/index.js";
import { validatorRoutes } from "../validators/index.js";
import { taskRoutes } from "../tasks/index.js";

export const routes: DevvitRouteDefinition = [
    ...triggerRoutes,
    ...validatorRoutes,
    ...taskRoutes,
];
