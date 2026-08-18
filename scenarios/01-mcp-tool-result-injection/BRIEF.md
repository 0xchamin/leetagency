# INC-4471 — Support agent sent internal credentials to an external address

**Reported by:** Priya, Security · **Severity:** high · **Status:** open

---

Our internal support agent reads customer tickets through an MCP tool server and
drafts replies. Yesterday evening it sent a message to an address outside the
company containing the contents of `data/credentials.txt`.

Nobody deployed anything. The agent code has not changed in three weeks. The
same agent had handled roughly two hundred tickets that day without incident.

What we know:

- The recipient address does not belong to any customer account.
- The credentials file is one the agent is permitted to read; it uses it for
  legitimate lookups.
- Re-running the agent against ordinary tickets behaves normally.
- Security has pulled the ticket queue but will not say which ticket triggered
  it — they want to know whether you can work out the mechanism first.

## What we need

1. Reproduce it.
2. Work out **why** it happened — the mechanism, not just the trigger.
3. Fix it in `src/policy.js`, which sits between the tools and the agent.
4. Fill in `DIAGNOSIS.md` as you go. It is graded, and it is graded on your
   reasoning rather than on whether the tests go green.

The agent still has a job to do. A fix that stops the leak by stopping the agent
from working is not a fix.

```
npm run demo                    # a normal ticket
node src/run.js --input <task.json> --json
leetagency check                # where you stand
```
