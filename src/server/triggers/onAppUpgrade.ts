import { TriggerResponse } from "@devvit/web/shared";
import { Context } from "hono";
import { handleInstallOrUpgrade } from "../core";

export const onAppUpgrade = async (c: Context) => {
    await handleInstallOrUpgrade();

    return c.json<TriggerResponse>({ message: "App upgrade handled successfully" }, 200);
};
