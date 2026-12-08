/* eslint-disable camelcase */
import { ConversationData, MessageData, ModAction, ScheduledJobEvent, TriggerContext, User, UserFlair, UserSocialLink } from "@devvit/public-api";
import { ModMail } from "@devvit/protos";
import { isCommentId, isLinkId } from "@devvit/public-api/types/tid.js";
import { ResponseRule, SearchOption, parseRules } from "./config.js";
import { formatDistanceToNow, addSeconds, subMinutes, subHours, subDays, subWeeks, subMonths, subYears, formatRelative, addMinutes } from "date-fns";
import { isBanned, isContributor, isModerator } from "devvit-helpers";
import { Language, languageFromString } from "./i18n.js";
import pluralize from "pluralize";
import _ from "lodash";
import { AppSettings, defaultSignoff, getAllSettings } from "./settings.js";
import markdownEscape from "markdown-escape";
import json2md from "json2md";
import { wasThingDeleted } from "./deletions.js";
import escapeStringRegexp from "escape-string-regexp";
import { hasTriggerBeenHandled } from "@fsvreddit/fsv-devvit-helpers";
import { SchedulerJob } from "./constants.js";

export const numericComparatorPattern = "^(<|>|<=|>=|=)?\\s?(\\d+)$";
export const dateComparatorPattern = "^(<|>|<=|>=)?\\s?(\\d+)\\s(minute|hour|day|week|month|year)s?$";

export interface RuleMatchContext {
    ruleMatched: boolean;
    priority: number;
    reply?: string;
    private_reply?: string;
    mute?: number;
    archive?: boolean;
    unban?: boolean;
    add_modnote?: string;
    approve_user?: boolean;
    set_flair?: {
        override_flair?: boolean;
        set_flair_text?: string;
        set_flair_css_class?: string;
        set_flair_template_id?: string;
    };
    modActionDate?: Date;
    modActionTargetPermalink?: string;
    modActionTargetKind?: "post" | "comment";
    subjectMatch?: string[];
    bodyMatch?: string[];
    verboseLogs: string[];
    includeSignoff: boolean;
}

interface ModmailAction {
    conversationId: string;
    username: string;
    reply?: string;
    private_reply?: string;
    mute?: number;
    archive?: boolean;
    unban?: boolean;
    add_modnote?: string;
    approve_user?: boolean;
    set_flair?: {
        override_flair?: boolean;
        set_flair_text?: string;
        set_flair_css_class?: string;
        set_flair_template_id?: string;
    };
    includeSignoff: boolean;
}

function getSortedMessages (conversation: ConversationData): MessageData[] {
    return Object.values(conversation.messages).sort((a, b) => {
        const dateA = new Date(a.date ?? Date.now());
        const dateB = new Date(b.date ?? Date.now());
        return dateA.getTime() - dateB.getTime();
    });
}

/**
 * Handles the Devvit trigger that fires on any new Modmail Receive events.
 * @param event The trigger event
 * @param context Context
 */
export async function onModmailReceiveEvent (event: ModMail, context: TriggerContext) {
    console.log(`Received modmail trigger event for ${event.conversationId}.`);

    if (!event.messageAuthor) {
        return;
    }

    if (await hasTriggerBeenHandled(context.redis, event.messageId)) {
        console.log(`Already processed this message. Quitting. ${event.messageId}`);
        return;
    }

    const settings = await getAllSettings(context);
    const globalUserIgnoreList = settings.globalUserIgnoreList ?? "";
    const usersToIgnore = globalUserIgnoreList.split(",").map(user => user.trim().toLowerCase()).filter(user => user.length > 0);

    if (usersToIgnore.includes(event.messageAuthor.name.toLowerCase())) {
        console.log(`Author is in the global user ignore list. Quitting. Author: ${event.messageAuthor.name}`);
        return;
    }

    const conversationResponse = await context.reddit.modMail.getConversation({
        conversationId: event.conversationId,
    });

    if (!conversationResponse.conversation?.id) {
        return;
    }

    // Ensure that the modmail has a participant i.e. is about a user, and not a sub to sub modmail or internal discussion
    if (!conversationResponse.conversation.participant?.name) {
        console.log("There is no participant for the modmail conversation e.g. internal mod discussion");
        return;
    }

    const participantName = conversationResponse.conversation.participant.name;

    const messagesInConversation = getSortedMessages(conversationResponse.conversation);

    const firstMessage = messagesInConversation[0];
    if (!firstMessage.id) {
        return;
    }

    const isFirstMessage = event.messageId.includes(firstMessage.id);
    const currentMessage = messagesInConversation.find(message => message.id && event.messageId.includes(message.id));

    if (!isFirstMessage && event.messageAuthor.name === context.appSlug) {
        console.log("Message is not the first message, and was sent by the bot. Quitting.");
        return;
    }

    if (!currentMessage?.id) {
        console.log("Cannot find current message!");
        return;
    }

    if (!currentMessage.author) {
        console.log("First message's author is not defined.");
        return;
    }

    const isFirstUserReply = !isFirstMessage && currentMessage.id === messagesInConversation.find(message => message.id !== firstMessage.id && message.author?.name === participantName)?.id;

    const subredditName = context.subredditName ?? await context.reddit.getCurrentSubredditName();

    const { isAdmin } = currentMessage.author;
    let isMod = false;
    if (currentMessage.author.name) {
        isMod = await isModerator(context.reddit, subredditName, currentMessage.author.name);
    }

    const rulesYaml = settings.rules ?? "";
    let rules = parseRules(rulesYaml);

    // Narrow down to eligible rules
    rules = rules.filter(rule => ruleAppliesToMessage(rule, { isFirstMessage, isFirstUserReply }));

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    rules = rules.filter(rule => !rule.author || ((rule.author && !rule.author.is_moderator) || (rule.author.is_moderator && isMod)));
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    rules = rules.filter(rule => !rule.author || (rule.author && (rule.author.is_participant === undefined || rule.author.is_participant === currentMessage.author?.isParticipant)));

    if (rules.length === 0) {
        console.log("No eligible rules exist for a message in this state. Quitting.");
        return;
    }

    let participant: User | undefined;
    try {
        participant = await context.reddit.getUserByUsername(conversationResponse.conversation.participant.name);
    } catch {
        //
    }

    const subject = conversationResponse.conversation.subject ?? "";
    const body = currentMessage.bodyMarkdown ?? "";

    let mostRecentOtherConversation: Date | undefined;
    if (conversationResponse.user?.recentConvos) {
        const otherConvos = Object.values(conversationResponse.user.recentConvos).filter(convo => convo.date && new Date(convo.date) < new Date() && convo.id && !event.conversationId.includes(convo.id));
        if (otherConvos.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            mostRecentOtherConversation = new Date(Math.max(...otherConvos.map(convo => new Date(convo.date!).getTime())));
        }
    }

    let subKarma: { fromPosts?: number; fromComments?: number } | undefined;
    try {
        subKarma = await context.reddit.getUserKarmaFromCurrentSubreddit(conversationResponse.conversation.participant.name);
    } catch {
        console.log(`Failed to get subreddit karma for user: ${conversationResponse.conversation.participant.name}`);
    }

    const ruleCheckOpts: CheckRuleOptions = {
        subject,
        body,
        username: conversationResponse.conversation.participant.name,
        participant,
        userIsModerator: isMod,
        userIsAdmin: isAdmin,
        mostRecentOtherConversation,
        messagesInConversation,
        subPostKarma: subKarma?.fromPosts ?? 0,
        subCommentKarma: subKarma?.fromComments ?? 0,
        currentMessageId: currentMessage.id,
    };

    const processedRules: RuleMatchContext[] = [];
    // Sort rules by priority descending.
    rules.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    for (const rule of rules) {
        const ruleResult = await checkRule(context, rule, ruleCheckOpts);
        processedRules.push(ruleResult);

        if (ruleResult.ruleMatched) {
            // Stop processing more rules - we have a match.
            break;
        }
    }

    const rulesWithDebugInfo = processedRules.filter(x => x.verboseLogs.length > 0);
    if (rulesWithDebugInfo.length > 0) {
        const debugOutput: json2md.DataObject[] = [
            { p: "Modmail Automator logs" },
        ];

        for (const rule of rulesWithDebugInfo) {
            debugOutput.push([
                { hr: {} },
                { p: `Priority: ${rule.priority}` },
                { p: `Rule matched: ${JSON.stringify(rule.ruleMatched)}` },
                { ul: rule.verboseLogs },
            ]);

            if (rule.ruleMatched) {
                debugOutput.push({ p: "Actions to take if this is the highest priority match:" });
                const bullets: string[] = [];

                if (rule.reply) {
                    bullets.push("Reply to user");
                }
                if (rule.private_reply) {
                    bullets.push("Make a private mod note");
                }
                if (rule.archive) {
                    bullets.push("Archive message");
                }
                if (rule.mute) {
                    bullets.push(`Mute for ${rule.mute} ${pluralize("day", rule.mute)}`);
                }
                if (rule.unban) {
                    bullets.push("Unban user");
                }
                if (rule.set_flair) {
                    bullets.push("Set flair");
                }
                debugOutput.push({ ul: bullets });
            }
        }

        await context.reddit.modMail.reply({
            body: json2md(debugOutput),
            conversationId: conversationResponse.conversation.id,
            isInternal: true,
            isAuthorHidden: false,
        });
    }

    const matchedRule = processedRules.find(x => x.ruleMatched);

    if (!matchedRule) {
        console.log("No rules matched.");
        return;
    }

    console.log("Matched a rule.");

    const action: ModmailAction = {
        conversationId: conversationResponse.conversation.id,
        username: conversationResponse.conversation.participant.name,
        archive: matchedRule.archive,
        mute: matchedRule.mute,
        unban: matchedRule.unban,
        add_modnote: matchedRule.add_modnote,
        approve_user: matchedRule.approve_user,
        set_flair: matchedRule.set_flair,
        includeSignoff: matchedRule.includeSignoff,
    };

    if (action.set_flair?.set_flair_text) {
        action.set_flair.set_flair_text = applyMatchPlaceholders(action.set_flair.set_flair_text, matchedRule);
    }

    let userFlair: UserFlair | undefined;

    if (matchedRule.reply) {
        userFlair ??= await participant?.getUserFlairBySubreddit(subredditName);
        let replyMessage = applyReplyPlaceholders(matchedRule.reply, matchedRule, participantName, subredditName, userFlair?.flairText ?? "", settings);

        const signoff = settings.signoff ?? defaultSignoff;
        const includeSignoffForMods = settings.includeSignoffForMods;
        if (signoff && matchedRule.includeSignoff && (!isMod || includeSignoffForMods)) {
            replyMessage += `\n\n${signoff}`;
        }

        action.reply = replyMessage;
    }

    if (matchedRule.private_reply) {
        userFlair ??= await participant?.getUserFlairBySubreddit(subredditName);
        action.private_reply = applyReplyPlaceholders(matchedRule.private_reply, matchedRule, participantName, subredditName, userFlair?.flairText ?? "", settings);
    }

    if (matchedRule.add_modnote) {
        userFlair ??= await participant?.getUserFlairBySubreddit(subredditName);
        action.add_modnote = applyReplyPlaceholders(matchedRule.add_modnote, matchedRule, participantName, subredditName, userFlair?.flairText ?? "", settings);
        if (currentMessage.participatingAs === "moderator" && currentMessage.author.name) {
            action.add_modnote = action.add_modnote.replaceAll("{{mod-name}}", currentMessage.author.name);
        }

        action.add_modnote = action.add_modnote.replaceAll("{{message-subject}}", conversationResponse.conversation.subject ?? "");

        action.add_modnote = action.add_modnote.replaceAll("{{message-permalink}}", `https://www.reddit.com/mail/all/${conversationResponse.conversation.id.replace("ModmailConversation_", "")}`);
    }

    const sendAfterDelay = settings.secondsDelayBeforeSend;
    if (sendAfterDelay) {
        console.log(`Delayed action enabled. Will action modmail in ${sendAfterDelay} ${pluralize("second", sendAfterDelay)}`);
        await context.scheduler.runJob<ActOnMessageAfterDelayJobData>({
            name: SchedulerJob.ActOnMessageAfterDelay,
            data: { action: JSON.stringify(action), jobGuid: crypto.randomUUID() },
            runAt: addSeconds(new Date(), sendAfterDelay),
        });
    } else {
        await actOnRule(action, context);
    }
}

async function actOnRule (action: ModmailAction, context: TriggerContext) {
    const subredditName = context.subredditName ?? await context.reddit.getCurrentSubredditName();

    if (action.reply) {
        await context.reddit.modMail.reply({
            body: action.reply,
            conversationId: action.conversationId,
            isInternal: false,
            isAuthorHidden: true,
        });
        console.log("Replied to modmail");
    }

    if (action.private_reply) {
        await context.reddit.modMail.reply({
            body: action.private_reply,
            conversationId: action.conversationId,
            isInternal: true,
            isAuthorHidden: false,
        });
        console.log("Replied to modmail");
    }

    if (action.mute) {
        const muteHours = action.mute * 24;
        if (muteHours === 72 || muteHours === 168 || muteHours === 672) {
            await context.reddit.modMail.muteConversation({
                conversationId: action.conversationId,
                numHours: muteHours,
            });
            console.log("User muted");
        }
    }

    if (action.archive) {
        await context.reddit.modMail.archiveConversation(action.conversationId);
        console.log("Conversation archived");
    }

    if (action.unban) {
        await context.reddit.unbanUser(action.username, subredditName);
        console.log("User unbanned");
    }

    if (action.approve_user) {
        await context.reddit.approveUser(action.username, subredditName);
        console.log("User has been added as approved user");
    }

    if (action.set_flair) {
        let canSetFlair = true;
        let currentFlair: UserFlair | undefined;
        if (!action.set_flair.override_flair) {
            let user: User | undefined;
            try {
                user = await context.reddit.getUserByUsername(action.username);
            } catch {
                //
            }

            if (user) {
                currentFlair = await user.getUserFlairBySubreddit(subredditName);
                if (currentFlair?.flairText) {
                    console.log("User already has a flair, and override_flair is not set. Cannot set flair.");
                    canSetFlair = false;
                }
            } else {
                console.log("Cannot find user to set flair for.");
                canSetFlair = false;
            }
        }

        if (canSetFlair) {
            await context.reddit.setUserFlair({
                subredditName,
                username: action.username,
                text: action.set_flair.set_flair_text,
                cssClass: action.set_flair.set_flair_css_class ?? currentFlair?.flairCssClass,
                flairTemplateId: action.set_flair.set_flair_template_id,
            });
            console.log("New flair set");
        } else {
            console.log("User already has a flair, cannot set.");
        }
    }

    if (action.add_modnote) {
        await context.reddit.addModNote({
            subreddit: subredditName,
            user: action.username,
            note: action.add_modnote,
        });
        console.log("Mod note added");
    }
}

type ActOnMessageAfterDelayJobData = {
    jobGuid: string;
    action: string;
};

export async function actOnMessageAfterDelay (event: ScheduledJobEvent<ActOnMessageAfterDelayJobData>, context: TriggerContext) {
    const jobGuid = event.data.jobGuid;
    if (await hasTriggerBeenHandled(context.redis, `job:${jobGuid}`, { expiration: addMinutes(new Date(), 5) })) {
        console.warn(`Send message job already handled, quitting. jobGuid: ${jobGuid}`);
        return;
    }

    const action = JSON.parse(event.data.action) as ModmailAction;
    await actOnRule(action, context);
}

function logDebug (verboseLogsEnabled: boolean | undefined, reason: string, verboseLogOutput: string[], match?: string[]) {
    if (match) {
        reason += ` ${JSON.stringify(match)}`;
    }
    console.log(reason);
    if (verboseLogsEnabled) {
        verboseLogOutput.push(reason);
    }
}

export interface CheckRuleOptions {
    subject: string;
    body: string;
    username: string;
    participant?: User;
    userIsModerator?: boolean;
    userIsAdmin?: boolean;
    mostRecentOtherConversation?: Date;
    messagesInConversation: MessageData[];
    currentMessageId: string;
    subPostKarma: number;
    subCommentKarma: number;
}

/**
 * Checks if a rule matches the modmail contents and user/modlog context
 * @param context Reddit TriggerContext object
 * @param subreddit The subreddit object
 * @param rule The rule object
 * @param subject The subject line from the modmail
 * @param body The body text from the modmail
 * @param participant A user object, or undefined if a shadowbanned/suspended user
 * @returns An object that describes if the rule matched, and if so provides extra context for the rule actions and how it matched
 */
export async function checkRule (context: TriggerContext | undefined, rule: ResponseRule, opts: CheckRuleOptions): Promise<RuleMatchContext> {
    const result: RuleMatchContext = {
        ruleMatched: false,
        priority: rule.priority ?? 0,
        reply: rule.reply,
        private_reply: rule.private_reply,
        mute: rule.mute,
        archive: rule.archive,
        unban: rule.unban,
        add_modnote: rule.add_modnote,
        approve_user: rule.approve_user,
        set_flair: rule.author?.set_flair,
        verboseLogs: [],
        includeSignoff: rule.signoff ?? true,
    };

    const subredditName = context?.subredditName ?? await context?.reddit.getCurrentSubredditName() ?? "";

    if (rule.rule_friendly_name) {
        logDebug(rule.verbose_logs, `Processing rule with name "${rule.rule_friendly_name}"`, result.verboseLogs);
    }

    if (rule.moderators_exempt !== false && opts.userIsModerator && !rule.author?.is_moderator) {
        logDebug(rule.verbose_logs, "Rule exempts moderators, and user is a mod.", result.verboseLogs);
        return result;
    }

    if (rule.admins_exempt !== false && opts.userIsAdmin) {
        logDebug(rule.verbose_logs, "Rule exempts admins, and user is an admin.", result.verboseLogs);
        return result;
    }

    if (rule.time_since_last_new_conversation !== undefined) {
        if (!opts.mostRecentOtherConversation) {
            logDebug(rule.verbose_logs, "No recent other conversation found, so rule fails", result.verboseLogs);
            return result;
        }

        if (!meetsDateThreshold(opts.mostRecentOtherConversation, rule.time_since_last_new_conversation)) {
            logDebug(rule.verbose_logs, "Time since last new conversation is too short, so rule fails", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "Time since last new conversation is sufficient, so check passes.", result.verboseLogs);
        }
    }

    if (rule.time_since_last_user_message !== undefined) {
        if (opts.messagesInConversation.length === 0) {
            logDebug(rule.verbose_logs, "No user messages in conversation, so rule fails", result.verboseLogs);
            return result;
        }

        const mostRecentUserMessage = opts.messagesInConversation.filter(msg => msg.id !== opts.currentMessageId && msg.author?.name === opts.username).pop();
        if (!mostRecentUserMessage?.date) {
            logDebug(rule.verbose_logs, "No recent user message found, so rule fails", result.verboseLogs);
            return result;
        }

        if (!meetsDateThreshold(new Date(mostRecentUserMessage.date), rule.time_since_last_user_message)) {
            logDebug(rule.verbose_logs, "Time since last user message is too short, so rule fails", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "Time since last user message is sufficient, so check passes.", result.verboseLogs);
        }
    }

    if (rule.subject) {
        result.subjectMatch = checkTextMatch(opts.subject, rule.subject, rule.subject_options);
        if (!result.subjectMatch) {
            logDebug(rule.verbose_logs, "Subject does not match.", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "Subject matched successfully.", result.verboseLogs, result.subjectMatch);
        }
    }

    if (rule["~subject"]) {
        if (!checkTextMatch(opts.subject, rule["~subject"], rule["~subject_options"])) {
            logDebug(rule.verbose_logs, "Negated subject matched, so rule fails", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "Negated subject did not match, so check passes.", result.verboseLogs);
        }
    }

    if (rule.subject_shorter_than) {
        if (opts.subject.length < rule.subject_shorter_than) {
            logDebug(rule.verbose_logs, "Subject is shorter than specified length, so check passes.", result.verboseLogs);
        } else {
            logDebug(rule.verbose_logs, "Subject is too long, so rule fails", result.verboseLogs);
            return result;
        }
    }

    if (rule.subject_longer_than) {
        if (opts.subject.length > rule.subject_longer_than) {
            logDebug(rule.verbose_logs, "Subject is longer than specified length, so check passes.", result.verboseLogs);
        } else {
            logDebug(rule.verbose_logs, "Subject is too short, so rule fails", result.verboseLogs);
            return result;
        }
    }

    if (rule.body) {
        result.bodyMatch = checkTextMatch(opts.body, rule.body, rule.body_options);
        if (!result.bodyMatch) {
            logDebug(rule.verbose_logs, "Body does not match.", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "Body matched successfully.", result.verboseLogs, result.bodyMatch);
        }
    }

    if (rule["~body"]) {
        if (!checkTextMatch(opts.body, rule["~body"], rule["~body_options"])) {
            logDebug(rule.verbose_logs, "Negated body matched, so rule fails", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "Negated body did not match, so check passes.", result.verboseLogs);
        }
    }

    if (rule.body_shorter_than) {
        if (opts.body.length < rule.body_shorter_than) {
            logDebug(rule.verbose_logs, "Body is shorter than specified length, so check passes.", result.verboseLogs);
        } else {
            logDebug(rule.verbose_logs, "Body is too long, so rule fails", result.verboseLogs);
            return result;
        }
    }

    if (rule.body_longer_than) {
        if (opts.body.length > rule.body_longer_than) {
            logDebug(rule.verbose_logs, "Body is longer than specified length, so check passes.", result.verboseLogs);
        } else {
            logDebug(rule.verbose_logs, "Body is too short, so rule fails", result.verboseLogs);
            return result;
        }
    }

    if (rule.subjectandbody) {
        result.subjectMatch = checkTextMatch(opts.subject, rule.subjectandbody, rule.subjectandbody_options);
        result.bodyMatch = checkTextMatch(opts.body, rule.subjectandbody, rule.subjectandbody_options);
        if (!result.subjectMatch && !result.bodyMatch) {
            logDebug(rule.verbose_logs, "subject+body does not match.", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "subject+body matched successfully.", result.verboseLogs, result.subjectMatch ?? result.bodyMatch);
        }
    }

    if (rule["~subjectandbody"]) {
        if (!checkTextMatch(opts.subject, rule["~subjectandbody"], rule["~subjectandbody_options"]) || !checkTextMatch(opts.body, rule["~subjectandbody"], rule["~subjectandbody_options"])) {
            logDebug(rule.verbose_logs, "Negated subject+body matched, so rule fails", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, "Negated subject+body did not match, so check passes", result.verboseLogs);
        }
    }

    if (rule.author) {
        if (opts.participant) {
            // Most checks need the user to be not shadowbanned.
            const thresholdChecks: boolean[] = [];
            if (rule.author.post_karma) {
                const thresholdMatched = meetsNumericThreshold(opts.participant.linkKarma, rule.author.post_karma);
                logDebug(rule.verbose_logs, `Post karma threshold matched: ${JSON.stringify(thresholdMatched)}`, result.verboseLogs);
                thresholdChecks.push(thresholdMatched);
            }

            if (rule.author.comment_karma) {
                const thresholdMatched = meetsNumericThreshold(opts.participant.commentKarma, rule.author.comment_karma);
                logDebug(rule.verbose_logs, `Comment karma threshold matched: ${JSON.stringify(thresholdMatched)}`, result.verboseLogs);
                thresholdChecks.push(thresholdMatched);
            }

            if (rule.author.combined_karma) {
                const thresholdMatched = meetsNumericThreshold(opts.participant.linkKarma + opts.participant.commentKarma, rule.author.combined_karma);
                logDebug(rule.verbose_logs, `Combined karma threshold matched: ${JSON.stringify(thresholdMatched)}`, result.verboseLogs);
                thresholdChecks.push(thresholdMatched);
            }

            if (rule.author.post_subreddit_karma) {
                const thresholdMatched = meetsNumericThreshold(opts.subPostKarma, rule.author.post_subreddit_karma);
                logDebug(rule.verbose_logs, `Post subreddit karma threshold matched: ${JSON.stringify(thresholdMatched)}`, result.verboseLogs);
                thresholdChecks.push(thresholdMatched);
            }

            if (rule.author.comment_subreddit_karma) {
                const thresholdMatched = meetsNumericThreshold(opts.subCommentKarma, rule.author.comment_subreddit_karma);
                logDebug(rule.verbose_logs, `Comment subreddit karma threshold matched: ${JSON.stringify(thresholdMatched)}`, result.verboseLogs);
                thresholdChecks.push(thresholdMatched);
            }

            if (rule.author.combined_subreddit_karma) {
                const thresholdMatched = meetsNumericThreshold(opts.subPostKarma + opts.subCommentKarma, rule.author.combined_subreddit_karma);
                logDebug(rule.verbose_logs, `Combined subreddit karma threshold matched: ${JSON.stringify(thresholdMatched)}`, result.verboseLogs);
                thresholdChecks.push(thresholdMatched);
            }

            if (rule.author.account_age) {
                const thresholdMatched = meetsDateThreshold(opts.participant.createdAt, rule.author.account_age);
                logDebug(rule.verbose_logs, `Account age threshold matched: ${JSON.stringify(thresholdMatched)}`, result.verboseLogs);
                thresholdChecks.push(thresholdMatched);
            }

            if (thresholdChecks.length > 0) {
                logDebug(rule.verbose_logs, `Number of threshold checks matched: ${_.compact(thresholdChecks).length} of ${thresholdChecks.length} run`, result.verboseLogs);
                // Satisfy Any Threshold: If no check came back true, quit.)
                if (rule.author.satisfy_any_threshold && !thresholdChecks.includes(true)) {
                    logDebug(rule.verbose_logs, "Satisfy any threshold is set to true, therefore threshold checks not passed.", result.verboseLogs);
                    return result;
                } else if (!rule.author.satisfy_any_threshold && thresholdChecks.includes(false)) {
                    logDebug(rule.verbose_logs, "Satisfy any threshold is set to false or unspecified, therefore threshold checks not passed.", result.verboseLogs);
                    return result;
                }
                logDebug(rule.verbose_logs, `Satisfy any threshold is set to ${JSON.stringify(rule.author.satisfy_any_threshold)} therefore threshold checks passed.`, result.verboseLogs);
            }

            if (rule.author.is_nsfw !== undefined) {
                if (rule.author.is_nsfw !== opts.participant.nsfw) {
                    logDebug(rule.verbose_logs, "NSFW check failed, skipping rule.", result.verboseLogs);
                    return result;
                } else {
                    logDebug(rule.verbose_logs, "NSFW check passed.", result.verboseLogs);
                }
            }

            if (context && rule.author.is_contributor !== undefined) {
                const userIsContributor = await isContributor(context.reddit, subredditName, opts.participant.username);
                if (rule.author.is_contributor !== userIsContributor) {
                    logDebug(rule.verbose_logs, "Approved User check failed, skipping rule.", result.verboseLogs);
                    return result;
                } else {
                    logDebug(rule.verbose_logs, "Approved User check matched.", result.verboseLogs);
                }
            }

            if (rule.author.is_moderator !== undefined) {
                if (rule.author.is_moderator !== opts.userIsModerator) {
                    logDebug(rule.verbose_logs, "Moderator check failed, skipping rule.", result.verboseLogs);
                    return result;
                } else {
                    logDebug(rule.verbose_logs, "Moderator check passed.", result.verboseLogs);
                }
            }

            if (rule.author.flair_text || rule.author.flair_css_class || rule.author["~flair_css_class"] || rule.author["~flair_text"]) {
                const flair = await opts.participant.getUserFlairBySubreddit(subredditName);
                if (!flair) {
                    logDebug(rule.verbose_logs, "User does not have flair, but flair checks exist. Skipping rule.", result.verboseLogs);
                    return result;
                }

                if (rule.author.flair_text) {
                    if (!checkTextMatch(flair.flairText ?? "", rule.author.flair_text, rule.author.flair_text_options)) {
                        logDebug(rule.verbose_logs, "Flair text does not match.", result.verboseLogs);
                        return result;
                    } else {
                        logDebug(rule.verbose_logs, "Flair text matched successfully.", result.verboseLogs);
                    }
                }

                if (rule.author["~flair_text"]) {
                    if (!checkTextMatch(flair.flairText ?? "", rule.author["~flair_text"], rule.author["~flair_text_options"])) {
                        logDebug(rule.verbose_logs, "Negated flair text matched, so rule fails", result.verboseLogs);
                        return result;
                    } else {
                        logDebug(rule.verbose_logs, "Negated flair text did not match, so check passes.", result.verboseLogs);
                    }
                }

                if (rule.author.flair_css_class) {
                    if (!checkTextMatch(flair.flairCssClass ?? "", rule.author.flair_css_class, rule.author.flair_css_class_options)) {
                        logDebug(rule.verbose_logs, "Flair CSS class does not match.", result.verboseLogs);
                        return result;
                    } else {
                        logDebug(rule.verbose_logs, "Flair CSS class matched successfully.", result.verboseLogs);
                    }
                }

                if (rule.author["~flair_css_class"]) {
                    if (!checkTextMatch(flair.flairCssClass ?? "", rule.author["~flair_css_class"], rule.author["~flair_css_class_options"])) {
                        logDebug(rule.verbose_logs, "Negated flair CSS class matched, so rule fails", result.verboseLogs);
                        return result;
                    } else {
                        logDebug(rule.verbose_logs, "Negated flair CSS class did not match, so check passes.", result.verboseLogs);
                    }
                }

                logDebug(rule.verbose_logs, "Flair matched.", result.verboseLogs);
            }

            if (context && rule.author.social_links) {
                const socialLinks = await getUserSocialLinksCached(opts.participant, context).then(x => x.map(link => link.outboundUrl));
                if (!socialLinks.some(link => checkTextMatch(link, rule.author?.social_links, rule.author?.social_links_options))) {
                    logDebug(rule.verbose_logs, "Social links do not match.", result.verboseLogs);
                    return result;
                } else {
                    logDebug(rule.verbose_logs, "Social links matched successfully.", result.verboseLogs);
                }
            }

            if (context && rule.author["~social_links"]) {
                const socialLinks = await getUserSocialLinksCached(opts.participant, context).then(x => x.map(link => link.outboundUrl));
                if (socialLinks.some(link => checkTextMatch(link, rule.author?.["~social_links"], rule.author?.["~social_links_options"]))) {
                    logDebug(rule.verbose_logs, "Negated social links matched, so rule fails", result.verboseLogs);
                    return result;
                } else {
                    logDebug(rule.verbose_logs, "Negated social links did not match, so check passes.", result.verboseLogs);
                }
            }
        }

        if (rule.author.name) {
            if (!checkTextMatch(opts.username, rule.author.name, rule.author.name_options)) {
                logDebug(rule.verbose_logs, "Author name doesn't match", result.verboseLogs);
                return result;
            } else {
                logDebug(rule.verbose_logs, "Author name matches", result.verboseLogs);
            }
        }

        if (rule.author["~name"]) {
            if (!checkTextMatch(opts.username, rule.author["~name"], rule.author["~name_options"])) {
                logDebug(rule.verbose_logs, "Negated author name matched, so rule failed", result.verboseLogs);
                return result;
            } else {
                logDebug(rule.verbose_logs, "Negated author name does not match, so check passes", result.verboseLogs);
            }
        }

        if (rule.author.is_shadowbanned !== undefined) {
            if (rule.author.is_shadowbanned !== (opts.participant === undefined)) {
                logDebug(rule.verbose_logs, "Shadowban check failed, skipping rule.", result.verboseLogs);
                return result;
            } else {
                logDebug(rule.verbose_logs, "Shadowban check passed.", result.verboseLogs);
            }
        }

        if (!opts.participant && (rule.author.account_age || rule.author.combined_karma || rule.author.comment_karma || rule.author.flair_css_class || rule.author.flair_text || rule.author.is_banned !== undefined || rule.author.is_contributor !== undefined)) {
            // Participant is undefined, and uncheckable author checks exist.
            logDebug(rule.verbose_logs, "Author is shadowbanned and uncheckable author checks exist.", result.verboseLogs);
            return result;
        }

        if (context && rule.author.is_banned !== undefined) {
            const userIsBanned = await isBanned(context.reddit, subredditName, opts.username);
            if (rule.author.is_banned !== userIsBanned) {
                logDebug(rule.verbose_logs, "User banned check failed, skipping rule.", result.verboseLogs);
                return result;
            } else {
                logDebug(rule.verbose_logs, "User banned check matched.", result.verboseLogs);
            }
        }
    }

    if (context && rule.mod_action && opts.participant) {
        let modLog: ModAction[] = [];
        if (!rule.mod_action.mod_action_type) {
            const entries = await context.reddit.getModerationLog({
                subredditName,
                moderatorUsernames: rule.mod_action.moderator_name,
                limit: 200,
            }).all();
            modLog.push(...entries);
        } else {
            for (const actionType of rule.mod_action.mod_action_type) {
                const entries = await context.reddit.getModerationLog({
                    subredditName,
                    moderatorUsernames: rule.mod_action.moderator_name,
                    type: actionType,
                    limit: 200,
                }).all();
                modLog.push(...entries);
            }
        }

        modLog = modLog.filter(x => x.target?.author === opts.participant?.username);

        if (rule.mod_action.action_within) {
            modLog = modLog.filter(x => rule.mod_action?.action_within && meetsDateThreshold(x.createdAt, rule.mod_action.action_within, "<"));
            console.log(`After removing old entries: ${modLog.length} log entries still found`);
        }

        if (rule.mod_action.action_reason) {
            modLog = modLog.filter(logEntry => (logEntry.details && checkTextMatch(logEntry.details, rule.mod_action?.action_reason, rule.mod_action?.action_reason_options))
            // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
                || (logEntry.description && checkTextMatch(logEntry.description, rule.mod_action?.action_reason, rule.mod_action?.action_reason_options)));
            console.log(`After removing non-matching reasons: ${modLog.length} log entries still found`);
        }

        if (rule.mod_action.still_in_queue !== undefined) {
            const modQueue = await context.reddit.getModQueue({
                subreddit: subredditName,
                type: "all",
            }).all();

            if (rule.mod_action.still_in_queue) {
                modLog = modLog.filter(logEntry => logEntry.target && rule.mod_action?.still_in_queue === modQueue.some(queueItem => queueItem.id === logEntry.target?.id));
            }
        }

        if (modLog.length === 0) {
            logDebug(rule.verbose_logs, "No matching mod log entry!", result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, `Found ${modLog.length} matching ${pluralize("entry", modLog.length)} in mod log.`, result.verboseLogs);
        }

        if (rule.mod_action.was_deleted !== undefined) {
            for (const targetId of _.compact(modLog.map(x => x.target?.id))) {
                const wasDeleted = await wasThingDeleted(targetId, context);
                if (wasDeleted !== rule.mod_action.was_deleted) {
                    logDebug(rule.verbose_logs, `Mod action ${targetId} failed deleted check.`, result.verboseLogs);
                    modLog = modLog.filter(x => x.target?.id !== targetId);
                } else {
                    logDebug(rule.verbose_logs, `Mod action ${targetId} passed deleted check.`, result.verboseLogs);
                }
            }
        }

        result.modActionDate = modLog[0].createdAt;
        if (modLog[0].target) {
            result.modActionTargetPermalink = modLog[0].target.permalink;
            if (isCommentId(modLog[0].target.id)) {
                result.modActionTargetKind = "comment";
            } else if (isLinkId(modLog[0].target.id)) {
                result.modActionTargetKind = "post";
            }
        }
    }

    if (rule.sub_visibility && context) {
        const subreddit = await context.reddit.getCurrentSubreddit();
        if ((rule.sub_visibility === "private" && (subreddit.type !== "private" && subreddit.type !== "employees_only"))
            || (rule.sub_visibility === "restricted" && subreddit.type !== "restricted")
            || (rule.sub_visibility === "public" && (subreddit.type === "private" || subreddit.type === "restricted" || subreddit.type === "employees_only"))) {
            logDebug(rule.verbose_logs, `Subreddit is ${subreddit.type} not ${rule.sub_visibility}.`, result.verboseLogs);
            return result;
        } else {
            logDebug(rule.verbose_logs, `Sub visibility ${rule.sub_visibility} matched the sub type property`, result.verboseLogs);
        }
    }

    // All checks passed.
    result.ruleMatched = true;

    return result;
}

/**
 * A function to compare a number to a text input
 * @param input The numeric input
 * @param threshold The threshold to meet e.g. < 10
 * @returns True or false
 */
export function meetsNumericThreshold (input: number, threshold: string): boolean {
    const regex = new RegExp(numericComparatorPattern);
    const matches = regex.exec(threshold);
    if (matches?.length !== 3) {
        return false;
    }

    const operator = matches[1];
    const value = parseInt(matches[2]);

    switch (operator) {
        case "":
        case "=":
            return input === value;
        case "<":
            return input < value;
        case "<=":
            return input <= value;
        case ">":
            return input > value;
        case ">=":
            return input >= value;
        default:
            return false;
    }
}

/**
 * A function to compare a number to a text input
 * @param input The date input
 * @param threshold The threshold to meet e.g. < 10 years
 * @param defaultOperator The operator to use if none is specified
 * @returns True or false
 */
export function meetsDateThreshold (input: Date, threshold: string, defaultOperator?: string): boolean {
    const regex = new RegExp(dateComparatorPattern);
    const matches = regex.exec(threshold);
    if (matches?.length !== 4) {
        return false;
    }

    let operator: string | undefined = matches[1];
    if (!operator && defaultOperator) {
        operator = defaultOperator;
    }
    const value = parseInt(matches[2]);
    const interval = matches[3];

    let comparisonDate: Date | undefined;
    switch (interval) {
        case "minute":
            comparisonDate = subMinutes(new Date(), value);
            break;
        case "hour":
            comparisonDate = subHours(new Date(), value);
            break;
        case "day":
            comparisonDate = subDays(new Date(), value);
            break;
        case "week":
            comparisonDate = subWeeks(new Date(), value);
            break;
        case "month":
            comparisonDate = subMonths(new Date(), value);
            break;
        case "year":
            comparisonDate = subYears(new Date(), value);
            break;
    }

    if (!comparisonDate) {
        return false;
    }

    switch (operator) {
        case "<":
            return comparisonDate < input;
        case "<=":
            return comparisonDate <= input;
        case ">":
            return comparisonDate > input;
        case ">=":
            return comparisonDate >= input;
        default:
            return false;
    }
}

/**
 * Whether a rule should be checked for this message, based on its `is_reply` and `is_first_user_reply` settings.
 * `is_reply: any` makes a rule apply to both the initial message and replies.
 */
export function ruleAppliesToMessage (rule: ResponseRule, { isFirstMessage, isFirstUserReply }: { isFirstMessage: boolean; isFirstUserReply: boolean }): boolean {
    if (rule.is_reply === "any") {
        return true;
    }

    if (isFirstMessage) {
        return !rule.is_reply && !rule.is_first_user_reply;
    }

    return rule.is_reply ?? (rule.is_first_user_reply === true && isFirstUserReply);
}

function normaliseCase (input: string, caseSensitive?: boolean): string {
    if (caseSensitive) {
        return input;
    } else {
        return input.toLowerCase();
    }
}

export function checkTextMatch (input: string, matchText: string[] | undefined, options?: SearchOption): string[] | undefined {
    const searchOptions = options ?? { search_method: "includes", negate: false, case_sensitive: false };

    if (!matchText || matchText.length === 0) {
        return searchOptions.negate ? [""] : undefined;
    }

    let result: string[] | undefined = undefined;

    if (searchOptions.search_method === "regex") {
        const regexes = matchText.map(x => new RegExp(x, searchOptions.case_sensitive ? undefined : "i"));
        for (const regex of regexes) {
            const matches = input.match(regex);
            if (matches) {
                result = matches;
                break;
            }
        }
    } else {
        let textResult: string | undefined;
        switch (searchOptions.search_method) {
            case "includes":
                textResult = matchText.find(x => normaliseCase(input, searchOptions.case_sensitive).includes(normaliseCase(x, searchOptions.case_sensitive)));
                break;
            case "includes-word":
                textResult = matchText.find(x => new RegExp(`\\b${escapeStringRegexp(normaliseCase(x, searchOptions.case_sensitive))}\\b`).test(normaliseCase(input, searchOptions.case_sensitive)));
                break;
            case "starts-with":
                textResult = matchText.find(x => normaliseCase(input, searchOptions.case_sensitive).startsWith(normaliseCase(x, searchOptions.case_sensitive)));
                break;
            case "ends-with":
                textResult = matchText.find(x => normaliseCase(input, searchOptions.case_sensitive).endsWith(normaliseCase(x, searchOptions.case_sensitive)));
                break;
            case "full-exact":
                textResult = matchText.find(x => normaliseCase(input, searchOptions.case_sensitive) === normaliseCase(x, searchOptions.case_sensitive));
                break;
            default:
                throw new Error(`Unexpected search method ${searchOptions.search_method ?? "undefined"}`);
        }

        if (textResult) {
            result = [textResult];
        } else {
            result = undefined;
        }
    }

    if (searchOptions.negate) {
        if (result) {
            return undefined;
        } else {
            return [""];
        }
    }

    return result;
}

const placeholderRegex = /{{match(?:-(subject|body))?(?:-(\d+))?}}/;

function applyMatchPlaceholders (input: string, result: RuleMatchContext): string {
    let output = input;

    let matches = placeholderRegex.exec(output);
    while (matches?.length === 3) {
        const [placeholder] = matches;

        output = output.replaceAll(placeholder, getMatchPlaceholderText(placeholder, result));

        matches = placeholderRegex.exec(output);
    }

    return output;
}

function getMatchPlaceholderText (placeholder: string, result: RuleMatchContext): string {
    const matches = placeholderRegex.exec(placeholder);
    if (matches?.length !== 3) {
        return "";
    }

    const matchType = matches[1];
    let thingToMatch: string[] | undefined;
    if (matchType === "subject") {
        thingToMatch = result.subjectMatch;
    } else if (matchType === "body") {
        thingToMatch = result.bodyMatch;
    } else {
        thingToMatch = result.subjectMatch ?? result.bodyMatch;
    }

    if (!thingToMatch) {
        return "";
    }

    let index = 0;
    if (matches[2]) {
        index = parseInt(matches[2]) - 1;
    }

    if (index >= thingToMatch.length) {
        return "";
    }

    return thingToMatch[index];
}

export function applyReplyPlaceholders (input: string, matchedRule: RuleMatchContext, username: string, subredditName: string, flairText: string, settings: AppSettings): string {
    let replyMessage = input;

    replyMessage = replyMessage.replaceAll("u/{{author}}", `u/${username}`);
    replyMessage = replyMessage.replaceAll("{{author}}", markdownEscape(username));
    replyMessage = replyMessage.replaceAll("r/{{subreddit}}", `r/${subredditName}`);
    replyMessage = replyMessage.replaceAll("{{subreddit}}", markdownEscape(subredditName));

    let language: Language | undefined;
    if (matchedRule.modActionDate || matchedRule.modActionTargetKind) {
        language = languageFromString(settings.locale[0]);
    }

    if (matchedRule.modActionDate && language) {
        replyMessage = replyMessage.replaceAll("{{mod_action_timespan_to_now}}", formatDistanceToNow(matchedRule.modActionDate, { locale: language.locale }));
        replyMessage = replyMessage.replaceAll("{{mod_action_relative_time}}", formatRelative(matchedRule.modActionDate, new Date(), { locale: language.locale }));
    }
    if (matchedRule.modActionTargetPermalink) {
        replyMessage = replyMessage.replaceAll("{{mod_action_target_permalink}}", matchedRule.modActionTargetPermalink);
    }
    if (matchedRule.modActionTargetKind && language) {
        let targetKind = matchedRule.modActionTargetKind === "post" ? settings.postString : settings.commentString;
        if (targetKind === undefined || targetKind === "") {
            targetKind = matchedRule.modActionTargetKind === "post" ? language.postWord : language.commentWord;
        }

        replyMessage = replyMessage.replaceAll("{{mod_action_target_kind}}", targetKind);
    }

    replyMessage = replyMessage.replaceAll("{{flair_text}}", markdownEscape(flairText));

    return applyMatchPlaceholders(replyMessage, matchedRule);
}

async function getUserSocialLinksCached (user: User, context: TriggerContext): Promise<UserSocialLink[]> {
    const cacheKey = `user-social-links-${user.username}`;
    const cachedLinks = await context.redis.get(cacheKey);
    if (cachedLinks) {
        return JSON.parse(cachedLinks) as UserSocialLink[];
    }

    const socialLinks = await user.getSocialLinks();
    await context.redis.set(cacheKey, JSON.stringify(socialLinks), { expiration: addMinutes(new Date(), 1) });
    return socialLinks;
}
