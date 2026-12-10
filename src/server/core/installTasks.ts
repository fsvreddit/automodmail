import { scheduler } from "@devvit/web/server";
import { AppSetting, SchedulerJob } from ".";
import { UpgradeNotifierData } from "@fsvreddit/fsv-devvit-web-helpers";

export async function handleInstallOrUpgrade () {
    console.log("Handling install or upgrade");
    const currentJobs = await scheduler.listJobs();

    const validJobNames = Object.values(SchedulerJob) as string[];
    const jobsToCancel = currentJobs.filter(job => "cron" in job || !validJobNames.includes(job.name));

    await Promise.all(jobsToCancel.map(job => scheduler.cancelJob(job.id)));

    const randomMinute = Math.floor(Math.random() * 60);
    const randomHour = Math.floor(Math.random() * 24);

    await scheduler.runJob<UpgradeNotifierData>({
        name: SchedulerJob.UpgradeNotifier,
        cron: `${randomMinute} ${randomHour} * * *`,
        data: {
            appFriendlyName: "Modmail Automator",
            settingName: AppSetting.UpgradeNotifier,
        },
    });

    console.log(`Scheduled upgrade notifier job at ${randomHour}:${randomMinute}`);
}
