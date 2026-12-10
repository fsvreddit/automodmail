import { TriggerResponse } from "@devvit/web/shared";
import { Context } from "hono";
import { handleInstallOrUpgrade } from "../core";

export const onAppInstall = async (c: Context) => {
    await handleInstallOrUpgrade();

    return c.json<TriggerResponse>({ message: "App install handled successfully" }, 200);
};
