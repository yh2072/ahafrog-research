# Open Serious Game

Turn research knowledge into a playable serious game (not a quiz) using OpenGame's template + debug layer; zero-key skill mode drives via the local agent.

## Try it

```bash
od plugin install ./serious-game-build
od plugin apply serious-game-build --input audience=VC
```

## Files

- `SKILL.md` — the canonical agent skill body.
- `open-design.json` — the versioned Open Design marketplace sidecar.

Edit `SKILL.md` to teach the agent how to perform the workflow.
Edit `open-design.json` to refine the marketplace card and inputs.
