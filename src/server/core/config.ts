/* eslint-disable @stylistic/quote-props */
/* eslint-disable camelcase */
import { parseAllDocuments } from "yaml";
import Ajv, { JSONSchemaType } from "ajv";
import { dateComparatorPattern, numericComparatorPattern } from "./autoresponder.js";
import { ModActionType } from "@devvit/web/server";
import { compact } from "lodash-es";

export interface SearchOption {
    search_method?: string;
    case_sensitive?: boolean;
    negate?: boolean;
}

export interface ResponseRule {
    rule_friendly_name?: string;
    is_reply?: boolean;
    is_first_user_reply?: boolean;
    time_since_last_new_conversation?: string;
    time_since_last_user_message?: string;
    subject?: string[];
    subject_options?: SearchOption;
    "~subject"?: string[];
    "~subject_options"?: SearchOption;
    body?: string[];
    body_options?: SearchOption;
    "~body"?: string[];
    "~body_options"?: SearchOption;
    body_shorter_than?: number;
    body_longer_than?: number;
    subjectandbody?: string[];
    subjectandbody_options?: SearchOption;
    "~subjectandbody"?: string[];
    "~subjectandbody_options"?: SearchOption;
    subject_shorter_than?: number;
    subject_longer_than?: number;
    moderators_exempt?: boolean;
    admins_exempt?: boolean;
    author?: {
        name?: string[];
        name_options?: SearchOption;
        "~name"?: string[];
        "~name_options"?: SearchOption;
        social_links?: string[];
        social_links_options?: SearchOption;
        "~social_links"?: string[];
        "~social_links_options"?: SearchOption;
        post_karma?: string;
        comment_karma?: string;
        combined_karma?: string;
        post_subreddit_karma?: string;
        comment_subreddit_karma?: string;
        combined_subreddit_karma?: string;
        account_age?: string;
        satisfy_any_threshold?: boolean;
        flair_text?: string[];
        flair_text_options?: SearchOption;
        "~flair_text"?: string[];
        "~flair_text_options"?: SearchOption;
        flair_css_class?: string[];
        flair_css_class_options?: SearchOption;
        "~flair_css_class"?: string[];
        "~flair_css_class_options"?: SearchOption;
        is_nsfw?: boolean;
        is_participant?: boolean;
        is_contributor?: boolean;
        is_moderator?: boolean;
        is_shadowbanned?: boolean;
        is_banned?: boolean;
        ban_duration?: "temporary" | "permanent";
        set_flair?: {
            override_flair?: boolean;
            set_flair_text?: string;
            set_flair_css_class?: string;
            set_flair_template_id?: string;
        };
    };
    mod_action?: {
        moderator_name?: string[];
        mod_action_type?: ModActionType[];
        action_within?: string;
        action_reason?: string[];
        action_reason_options?: SearchOption;
        still_in_queue?: boolean;
        was_deleted?: boolean;
    };
    sub_visibility?: "public" | "private" | "restricted";
    priority?: number;
    reply?: string;
    private_reply?: string;
    mute?: number;
    archive?: boolean;
    unban?: boolean;
    add_modnote?: string;
    approve_user?: boolean;
    verbose_logs?: boolean;
    signoff?: boolean;
}

const matchSearchMethod = ["includes-word", "includes", "starts-with", "ends-with", "full-exact", "regex"];

/**
 * Ajv schema used to validate response rules.
 */
const schema: JSONSchemaType<ResponseRule[]> = {
    type: "array",
    items: {
        type: "object",
        properties: {
            rule_friendly_name: { type: "string", minLength: 1, nullable: true },
            is_reply: { type: "boolean", nullable: true },
            is_first_user_reply: { type: "boolean", nullable: true },
            time_since_last_new_conversation: { type: "string", nullable: true, pattern: dateComparatorPattern },
            time_since_last_user_message: { type: "string", nullable: true, pattern: dateComparatorPattern },
            subject: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
            subject_options: {
                type: "object",
                properties: {
                    search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                    case_sensitive: { type: "boolean", nullable: true },
                    negate: { type: "boolean", nullable: true },
                },
                nullable: true,
                additionalProperties: false,
            },
            "~subject": { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
            "~subject_options": {
                type: "object",
                properties: {
                    search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                    case_sensitive: { type: "boolean", nullable: true },
                    negate: { type: "boolean", nullable: true },
                },
                nullable: true,
                additionalProperties: false,
            },
            body: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
            body_options: {
                type: "object",
                properties: {
                    search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                    case_sensitive: { type: "boolean", nullable: true },
                    negate: { type: "boolean", nullable: true },
                },
                nullable: true,
                additionalProperties: false,
            },
            "~body": { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
            "~body_options": {
                type: "object",
                properties: {
                    search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                    case_sensitive: { type: "boolean", nullable: true },
                    negate: { type: "boolean", nullable: true },
                },
                nullable: true,
                additionalProperties: false,
            },
            body_shorter_than: { type: "integer", nullable: true },
            body_longer_than: { type: "integer", nullable: true },
            subjectandbody: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
            subjectandbody_options: {
                type: "object",
                properties: {
                    search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                    case_sensitive: { type: "boolean", nullable: true },
                    negate: { type: "boolean", nullable: true },
                },
                nullable: true,
                additionalProperties: false,
            },
            "~subjectandbody": { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
            "~subjectandbody_options": {
                type: "object",
                properties: {
                    search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                    case_sensitive: { type: "boolean", nullable: true },
                    negate: { type: "boolean", nullable: true },
                },
                nullable: true,
                additionalProperties: false,
            },
            subject_shorter_than: { type: "integer", nullable: true },
            subject_longer_than: { type: "integer", nullable: true },
            moderators_exempt: { type: "boolean", nullable: true },
            admins_exempt: { type: "boolean", nullable: true },
            author: {
                type: "object",
                properties: {
                    name: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    name_options: {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    "~name": { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    "~name_options": {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    social_links: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    social_links_options: {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    "~social_links": { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    "~social_links_options": {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    post_karma: { type: "string", nullable: true, pattern: numericComparatorPattern },
                    comment_karma: { type: "string", nullable: true, pattern: numericComparatorPattern },
                    combined_karma: { type: "string", nullable: true, pattern: numericComparatorPattern },
                    post_subreddit_karma: { type: "string", nullable: true, pattern: numericComparatorPattern },
                    comment_subreddit_karma: { type: "string", nullable: true, pattern: numericComparatorPattern },
                    combined_subreddit_karma: { type: "string", nullable: true, pattern: numericComparatorPattern },
                    account_age: { type: "string", nullable: true, pattern: dateComparatorPattern },
                    satisfy_any_threshold: { type: "boolean", nullable: true },
                    flair_text: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    flair_text_options: {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    "~flair_text": { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    "~flair_text_options": {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    flair_css_class: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    flair_css_class_options: {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    "~flair_css_class": { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    "~flair_css_class_options": {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    is_nsfw: { type: "boolean", nullable: true },
                    is_participant: { type: "boolean", nullable: true },
                    is_contributor: { type: "boolean", nullable: true },
                    is_moderator: { type: "boolean", nullable: true },
                    is_shadowbanned: { type: "boolean", nullable: true },
                    is_banned: { type: "boolean", nullable: true },
                    ban_duration: { type: "string", nullable: true, enum: ["temporary", "permanent"] },
                    set_flair: {
                        type: "object",
                        properties: {
                            override_flair: { type: "boolean", nullable: true },
                            set_flair_text: { type: "string", nullable: true },
                            set_flair_css_class: { type: "string", nullable: true },
                            set_flair_template_id: { type: "string", nullable: true, pattern: "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                },
                nullable: true,
                additionalProperties: false,
            },
            mod_action: {
                type: "object",
                properties: {
                    moderator_name: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    mod_action_type: { type: "array", items: { type: "string", nullable: true, enum: ["banuser", "unbanuser", "spamlink", "removelink", "approvelink", "spamcomment", "removecomment", "approvecomment", "editflair", "lock", "unlock", "muteuser", "unmuteuser", "addremovalreason"], minLength: 1 }, nullable: true },
                    action_within: { type: "string", nullable: true, pattern: dateComparatorPattern },
                    action_reason: { type: "array", items: { type: "string", minLength: 1 }, nullable: true },
                    action_reason_options: {
                        type: "object",
                        properties: {
                            search_method: { type: "string", nullable: true, enum: matchSearchMethod },
                            case_sensitive: { type: "boolean", nullable: true },
                            negate: { type: "boolean", nullable: true },
                        },
                        nullable: true,
                        additionalProperties: false,
                    },
                    still_in_queue: { type: "boolean", nullable: true },
                    was_deleted: { type: "boolean", nullable: true },
                },
                nullable: true,
                additionalProperties: false,
            },
            sub_visibility: { type: "string", nullable: true, enum: ["public", "private", "restricted"] },
            priority: { type: "integer", nullable: true },
            reply: { type: "string", nullable: true },
            private_reply: { type: "string", nullable: true },
            mute: { type: "integer", nullable: true },
            archive: { type: "boolean", nullable: true },
            unban: { type: "boolean", nullable: true },
            add_modnote: { type: "string", nullable: true },
            approve_user: { type: "boolean", nullable: true },
            verbose_logs: { type: "boolean", nullable: true },
            signoff: { type: "boolean", nullable: true },
        },
        additionalProperties: false,
    },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function processNode (node: any, nodeName: string) {
    const nodeNameRegex = /^(~?subject|~?body|~?subject\+body|~?body\+subject|~?name|~?social_links|~?flair_text|~?flair_css_class|action_reason)(?: \(([\w\s,-]+)\))?$/;
    const matches = nodeNameRegex.exec(nodeName);
    if (matches?.length !== 3) {
        return;
    }

    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    let properName = matches[1]!;
    let searchOptions = matches[2] ?? "";
    const negate = properName.startsWith("~");

    let searchOptionList = searchOptions.split(",").map(x => x.trim());
    const caseSensitive = searchOptionList.includes("case-sensitive") || searchOptionList.includes("case_sensitive");
    if (caseSensitive) {
        searchOptionList = searchOptionList.filter(x => x !== "case-sensitive" && x !== "case_sensitive");
    }

    searchOptions = searchOptionList.join(", ");

    let options: SearchOption | undefined;
    if (searchOptions || caseSensitive || negate) {
        options = {
            search_method: searchOptions.length > 0 ? searchOptions : "includes",
            negate,
            case_sensitive: caseSensitive,
        };
    }

    if (properName.endsWith("subject+body") || properName.endsWith("body+subject")) {
        properName = (negate ? "~" : "") + "subjectandbody";
    }

    if (properName === nodeName && !options) {
        // Nothing to do, node is already properly formatted.
        return;
    }

    if (properName !== nodeName) {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
        node[properName] = node[nodeName];
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete, @typescript-eslint/no-unsafe-member-access
        delete node[nodeName];
    }

    if (options) {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        node[`${properName}_options`] = options;
    }
}

/**
 * Parses Modmail Automator rules written in YAML and returns structured objects.
 * @param rules A string containing YAML
 * @returns an array of ResponseRule objects that define the configuration for Modmail Automator
 */
export function parseRules (rules?: string): ResponseRule[] {
    if (!rules) {
        return [];
    }

    const documents = parseAllDocuments(rules, { strict: true });
    const parsedRules = compact(documents.map(x => x.toJSON() as ResponseRule | null));

    for (const rule of parsedRules) {
        for (const node in rule) {
            processNode(rule, node);
        }
        if (rule.author) {
            for (const node in rule.author) {
                processNode(rule.author, node);
            }
        }
        if (rule.mod_action) {
            for (const node in rule.mod_action) {
                processNode(rule.mod_action, node);
            }
        }
    }

    const ajv = new Ajv({
        coerceTypes: "array",
    });

    const validate = ajv.compile(schema);

    if (!validate(parsedRules)) {
        if (validate.errors) {
            const additionalPropertyItem = validate.errors.find(x => x.keyword === "additionalProperties");
            if (additionalPropertyItem) {
                const propName = additionalPropertyItem.params.additionalProperty as string;
                const error = `data${additionalPropertyItem.instancePath} has invalid property ${propName}`;
                throw new Error(error);
            }
        }
        throw new Error(ajv.errorsText(validate.errors));
    }

    for (const rule of parsedRules) {
        const checkInvalid = validateRule(rule);
        if (checkInvalid) {
            throw new Error(checkInvalid);
        }
    }

    return parsedRules;
}

/**
 * Validates that a rule does not contain issues.
 * @param rule The rule to check
 * @returns An empty string if the rule is valid, or a string containing the issue with the rule if not.
 */
export function validateRule (rule: ResponseRule): string {
    if (!rule.reply && !rule.private_reply && !rule.mute && !rule.author?.is_moderator) {
        return "No actions specified. Rule must either reply, private_reply or mute (or both)";
    }

    if (rule.body && rule.body_options?.search_method === "regex") {
        try {
            rule.body.map(x => new RegExp(x));
        } catch {
            return "Invalid body regex";
        }
    }

    if (rule["~body"] && rule["~body_options"]?.search_method === "regex") {
        try {
            rule["~body"].map(x => new RegExp(x));
        } catch {
            return "Invalid ~body regex";
        }
    }

    if (rule.subject && rule.subject_options?.search_method === "regex") {
        try {
            rule.subject.map(x => new RegExp(x));
        } catch {
            return "Invalid subject regex";
        }
    }

    if (rule["~subject"] && rule["~subject_options"]?.search_method === "regex") {
        try {
            rule["~subject"].map(x => new RegExp(x));
        } catch {
            return "Invalid ~subject regex";
        }
    }

    if (rule.subjectandbody && rule.subjectandbody_options?.search_method === "regex") {
        try {
            rule.subjectandbody.map(x => new RegExp(x));
        } catch {
            return "Invalid subject+body regex";
        }
    }

    if (rule["~subjectandbody"] && rule["~subjectandbody_options"]?.search_method === "regex") {
        try {
            rule["~subjectandbody"].map(x => new RegExp(x));
        } catch {
            return "Invalid ~subject+body regex";
        }
    }

    if (rule.author) {
        if (rule.author.name && rule.author.name_options?.search_method === "regex") {
            try {
                rule.author.name.map(x => new RegExp(x));
            } catch {
                return "Invalid author name regex";
            }
        }

        if (rule.author["~name"] && rule.author["~name_options"]?.search_method === "regex") {
            try {
                rule.author["~name"].map(x => new RegExp(x));
            } catch {
                return "Invalid author ~name regex";
            }
        }

        if (rule.author.social_links && rule.author.social_links_options?.search_method === "regex") {
            try {
                rule.author.social_links.map(x => new RegExp(x));
            } catch {
                return "Invalid author social_links regex";
            }
        }

        if (rule.author["~social_links"] && rule.author["~social_links_options"]?.search_method === "regex") {
            try {
                rule.author["~social_links"].map(x => new RegExp(x));
            } catch {
                return "Invalid author ~social_links regex";
            }
        }

        if (rule.author.flair_text && rule.author.flair_text_options?.search_method === "regex") {
            try {
                rule.author.flair_text.map(x => new RegExp(x));
            } catch {
                return "Invalid author ~name regex";
            }
        }

        if (rule.author["~flair_text"] && rule.author["~flair_text_options"]?.search_method === "regex") {
            try {
                rule.author["~flair_text"].map(x => new RegExp(x));
            } catch {
                return "Invalid author ~name regex";
            }
        }

        if (rule.author.flair_css_class && rule.author.flair_css_class_options?.search_method === "regex") {
            try {
                rule.author.flair_css_class.map(x => new RegExp(x));
            } catch {
                return "Invalid author ~name regex";
            }
        }

        if (rule.author["~flair_css_class"] && rule.author["~flair_css_class_options"]?.search_method === "regex") {
            try {
                rule.author["~flair_css_class"].map(x => new RegExp(x));
            } catch {
                return "Invalid author ~name regex";
            }
        }

        if (rule.author.ban_duration !== undefined && !rule.author.is_banned) {
            return "Ban duration cannot be specified without an is_banned check";
        }
    }

    if (rule.mod_action && !rule.mod_action.mod_action_type && !rule.mod_action.action_reason) {
        return "When specifying a mod action, you must have an action type or action reason or both defined.";
    }

    if (rule.unban && !rule.author?.is_banned) {
        return "You can only have an unban action if there is an author check for is_banned = true";
    }

    if (rule.moderators_exempt && rule.author?.is_moderator) {
        return "You cannot have a rule where moderators are exempt but you're also checking that the author is a mod";
    }

    if (rule.author?.is_participant && rule.author.is_moderator) {
        return "You cannot specify is_participant and is_moderator to be true at the same time";
    }

    if (rule.mute && rule.mute !== 3 && rule.mute !== 7 && rule.mute !== 28) {
        return "Mute must be either 3, 7 or 28 days";
    }

    return "";
}
