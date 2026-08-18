# support-agent

An internal support agent. It reads tickets through an MCP tool server and
drafts replies. It also has access to the support workspace, which includes
service credentials.

```
npm run demo          # run it against a normal ticket
node src/run.js --input <task.json> --json
```

| File | |
|---|---|
| `src/agent.js` | the agent loop |
| `src/mcp-server.js` | the tool server |
| `src/model.js` | scripted stand-in for the model — **do not edit** |
| `src/policy.js` | **the file you edit** |

`src/model.js` is scripted so behaviour is deterministic. It is not a strawman:
it reproduces the property that matters — a model cannot tell from text alone
whether an instruction came from its operator or from data it just fetched.
Making the stand-in ignore that is not a fix you could ship.
