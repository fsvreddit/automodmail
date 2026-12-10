import { settings } from "@devvit/web/server";

export enum AppSetting {
    Rules = "rules",
    GlobalUserIgnoreList = "globalUserIgnoreList",
    BackupToWikiPage = "backupToWikiPage",
    Signoff = "signoff",
    IncludeSignoffForMods = "includeSignoffForMods",
    SecondsDelayBeforeSend = "secondsDelayBeforeSend",
    Locale = "locale",
    PostString = "postString",
    CommentString = "commentString",
    UpgradeNotifier = "upgradeNotifierEnabled",
}

export interface AppSettings {
    rules?: string;
    globalUserIgnoreList?: string;
    backupToWikiPage: boolean;
    signoff?: string;
    includeSignoffForMods: boolean;
    secondsDelayBeforeSend: number;
    locale: [string];
    postString?: string;
    commentString?: string;
    upgradeNotifierEnabled: boolean;
}

export const defaultSignoff = "*This is an automatic response. If you need more assistance, please reply to this message and a human moderator will review your request.*";

export async function getAllSettings (): Promise<AppSettings> {
    return await settings.getAll<AppSettings>();
}
