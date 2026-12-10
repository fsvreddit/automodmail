/* eslint-disable @typescript-eslint/no-non-null-assertion */
import { vi } from "vitest";

vi.hoisted(() => {
    // @ts-expect-error config stub for tests
    globalThis.devvit = { config: {} };
});

vi.mock("@devvit/web/server", () => ({
    context: {
        subredditId: "t5_test",
        subredditName: "BotBouncer",
    },
    redis: {},
}));

import { parseRules } from "./config.js";

test("Simple valid", () => {
    const input = `---
subject: [Foo]
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).not.toThrow();
});

test("Mute for noninteger duration", () => {
    const input = `---
subject: [Foo]
mute: 1.4
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("Nonexistent test", () => {
    const input = `---
subject: [Foo]
subreddit_name: testsub
mute: 3
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("Valid regex", () => {
    const input = `---
subject (regex): ["abc[de]f"]
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).not.toThrow();
});

test("Invalid regex", () => {
    const input = `---
subject (regex): ["abc[def"]
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("String not array of string works due to type coercion", () => {
    const input = `---
subject: Hello
mute: 28
---`;

    const rules = parseRules(input);
    const subject = rules[0]?.subject;
    if (!subject) {
        assert.fail("Subject not defined");
    }

    expect(subject).toHaveLength(1);
    expect(subject[0]).toEqual("Hello");
});

test("Numeric comparator valid", () => {
    const input = `---
subject: Hello
author:
    post_karma: "> 100"
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).not.toThrow();
});

test("Numeric comparator invalid", () => {
    const input = `---
subject: Hello
author:
    post_karma: "> banana"
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("Date comparator valid", () => {
    const input = `---
subject: Hello
author:
    account_age: "15 minutes"
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).not.toThrow();
});

test("Date comparator invalid", () => {
    const input = `---
subject: Hello
author:
    account_age: "15 minues"
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("Real Mod Action", () => {
    const input = `---
subject: Hello
mod_action:
    mod_action_type: "banuser"
    action_within: "15 minutes"
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).not.toThrow();
});

test("Nonexistent Mod Action", () => {
    const input = `---
subject: Hello
mod_action:
    mod_action_type: "huguser"
    action_within: "15 minutes"
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("Negated subject", () => {
    const input = `---
~subject: Hello
mod_action:
    mod_action_type: "banuser"
    action_within: "15 minutes"
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule["~subject"]).toBeDefined();
    expect(rule["~subject_options"]).toBeDefined();
    expect(rule["~subject_options"]?.negate).toBeTruthy();
});

test("Negated invalid check on rule", () => {
    const input = `---
subject: Hello
mod_action:
    ~mod_action_type: "banuser"
    action_within: "15 minutes"
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("Comments handled properly", () => {
    const input = `---
subject: Hello # This is a comment and shouldn't show.
mute: 28
---`;

    const rules = parseRules(input);
    expect(rules[0]?.subject).toEqual(["Hello"]);
});

test("Search Options (subject)", () => {
    const input = `---
subject (regex): Hello
mute: 28
---`;

    const rules = parseRules(input);
    const rule = rules[0]!;
    expect(rule.subject).toEqual(["Hello"]);
    expect(rule.subject_options).toBeDefined();
    expect(rule.subject_options?.search_method).toEqual("regex");
    expect(rule.subject_options?.negate).toBeFalsy();
    expect(rule.subject_options?.case_sensitive).toBeFalsy();
});

test("Search Options (body, case_sensitive)", () => {
    const input = `---
body (full-exact, case_sensitive): Hello
mute: 28
---`;

    const rules = parseRules(input);
    const rule = rules[0]!;
    expect(rule.body).toBeDefined();
    expect(rule.body).toEqual(["Hello"]);
    expect(rule.body_options).toBeDefined();
    expect(rule.body_options?.search_method).toEqual("full-exact");
    expect(rule.body_options?.negate).toBeFalsy();
    expect(rule.body_options?.case_sensitive).toBeTruthy();
});

test("Search Options (body, case-sensitive)", () => {
    const input = `---
body (full-exact, case-sensitive): Hello
mute: 28
---`;

    const rules = parseRules(input);
    const rule = rules[0]!;
    expect(rule.body).toBeDefined();
    expect(rule.body).toEqual(["Hello"]);
    expect(rule.body_options).toBeDefined();
    expect(rule.body_options?.search_method).toEqual("full-exact");
    expect(rule.body_options?.negate).toBeFalsy();
    expect(rule.body_options?.case_sensitive).toBeTruthy();
});

test("Invalid search option", () => {
    const input = `---
body (reverse-order): Hello
mute: 28
---`;

    const t = () => {
        parseRules(input);
    };

    expect(t).toThrow();
});

test("New name regex", () => {
    const input = `---
subject: Hello
author:
    name (regex): "steve"
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule.author).toBeDefined();
    expect(rule.author?.name_options).toBeDefined();
    expect(rule.author?.name_options?.search_method).toEqual("regex");
});

test("Negated name", () => {
    const input = `---
subject: Hello
author:
    ~name: "spez"
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule.author).toBeDefined();
    expect(rule.author?.["~name"]).toEqual(["spez"]);
    expect(rule.author?.["~name_options"]).toBeDefined();
    expect(rule.author?.["~name_options"]?.negate).toBeTruthy();
});

test("Social links with options", () => {
    const input = `---
subject: Hello
author:
    social_links (full-exact, case_sensitive): "twitter.com/spez"
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule.author).toBeDefined();
    expect(rule.author?.social_links).toEqual(["twitter.com/spez"]);
    expect(rule.author?.social_links_options).toBeDefined();
    expect(rule.author?.social_links_options?.search_method).toEqual("full-exact");
    expect(rule.author?.social_links_options?.case_sensitive).toBeTruthy();
});

test("Negated social links", () => {
    const input = `---
subject: Hello
author:
    ~social_links: "twitter.com/spez"
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule.author).toBeDefined();
    expect(rule.author?.["~social_links"]).toEqual(["twitter.com/spez"]);
    expect(rule.author?.["~social_links_options"]).toBeDefined();
    expect(rule.author?.["~social_links_options"]?.negate).toBeTruthy();
});

test("Both subject and ~subject", () => {
    const input = `---
subject: Hello
~subject: Goodbye
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule.subject).toEqual(["Hello"]);
    expect(rule.subject_options?.negate).toBeFalsy();
    expect(rule["~subject"]).toEqual(["Goodbye"]);
    expect(rule["~subject_options"]?.negate).toBeTruthy();
});

test("Both body and ~body", () => {
    const input = `---
body: Hello
~body: Goodbye
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule.body).toEqual(["Hello"]);
    expect(rule.body_options?.negate).toBeFalsy();
    expect(rule["~body"]).toEqual(["Goodbye"]);
    expect(rule["~body_options"]?.negate).toBeTruthy();
});

test("Both author name and ~name", () => {
    const input = `---
author:
    name: "spez"
    ~name: "PossibleCrit"
mute: 28
---`;

    const rules = parseRules(input);

    const rule = rules[0]!;
    expect(rule.author).toBeDefined();
    expect(rule.author?.name).toEqual(["spez"]);
    expect(rule.author?.name_options?.negate).toBeFalsy();
    expect(rule.author?.["~name"]).toEqual(["PossibleCrit"]);
    expect(rule.author?.["~name_options"]?.negate).toBeTruthy();
});

test("Set Flair", () => {
    const input = `---
author:
    name: "spez"
    set_flair:
        override_flair: true
        set_flair_text: "flairy flair"
        set_flair_css_class: "user"
mute: 28
---`;

    const rules = parseRules(input);
    const rule = rules[0]!;
    expect(rule.author).toBeDefined();
    expect(rule.author?.set_flair).toBeDefined();
    expect(rule.author?.set_flair?.set_flair_text).toEqual("flairy flair");
    expect(rule.author?.set_flair?.set_flair_css_class).toEqual("user");
});

test("Action reason with options subject", () => {
    const input = `---
subject: Removed
mod_action:
    moderator_name: "AutoModerator"
    mod_action_type: "removecomment"
    action_reason (regex): "^Match Thread -"
    action_within: "15 minutes"
mute: 28
---`;

    const rules = parseRules(input);
    const rule = rules[0]!;
    expect(rule.mod_action).toBeDefined();
    expect(rule.mod_action?.action_reason).toBeDefined();
    expect(rule.mod_action?.action_reason).toEqual(["^Match Thread -"]);
    expect(rule.mod_action?.action_reason_options).toBeDefined();
    expect(rule.mod_action?.action_reason_options?.search_method).toEqual("regex");
});
