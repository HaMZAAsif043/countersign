# Interview kit: one developer, 30 minutes

Goal: find out whether this team **loses track of pending approvals across several workflows**.
Not: get them to say Countersign is nice. Compliments are not data; past behaviour is.

## 1. Message to send

> Hey! I'm researching how teams handle human approvals for AI agents and automations
> (an agent drafts something, a person checks it before it goes out). You're the first person I
> thought of. Could I grab 30 minutes this week to hear how you do it today? Not selling anything,
> I just want to learn from a real setup.

## 2. Questions (past behaviour only, don't show anything yet)

Ask, then stay quiet. Write down their exact words **in your own private notes, never in this repo**.

1. Which of your agents or automations need a person to approve something before it happens?
   *(Count them. One or several?)*
2. Walk me through the **last** approval that was delayed or missed. What happened? What did it cost?
3. Where do pending approvals live today? (Slack threads, Zapier/n8n runs, a help desk, email, a framework UI…)
4. Who is responsible for approving? What happens when they're away?
5. If I asked you right now, "what's still waiting on your team?", how would you find out? Show me.
6. Have you tried to fix this? What did you try, and why did you stop?
7. If this disappeared tomorrow, what would you do?

## 3. Only then: the demo (watch, don't help)

- Share the GitHub link. Ask them to follow the README quickstart themselves.
- **Time it** from opening the README to their first approval landing. Target: under 5 minutes.
- Note every place they hesitate or ask a question. Each one is a docs fix.
- Ask: "Which of your workflows would you plug into this first? What would stop you?"

## 4. Decision rules (decided before the call)

| What you hear | Decision |
|---|---|
| A real delayed/missed approval caused by **finding** or **owning** pending items across **2+ workflows** | **Go:** offer a 1-week trial on two of their workflows |
| One workflow, a Slack approval step that works fine | **Stop Countersign.** Record it as the answer and test backup verification next |
| "Interesting, maybe later" with no recent painful example | Counts as **stop**. Politeness isn't demand |

## 5. Notes template

- Team / what their agents do:
- Number of workflows needing approval:
- Where pending items live today:
- Last delayed/missed approval (their words):
- Cost of it:
- What they tried before:
- Time to first approval with the quickstart: ___ min, stuck at:
- Decision (go / stop) and why:

**This repo is public.** Keep raw notes (names, quotes, incident details, company info) private.
Commit only a redacted summary to `MEMO.md`: no names, no company, no quotes they haven't agreed to share,
incidents described in general terms ("a refund reply waited 2 days").
