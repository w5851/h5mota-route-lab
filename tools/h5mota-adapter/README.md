# h5mota-adapter

TypeScript-side adapter for H5Mota project data.

The first target is not arbitrary site automation. It is a narrow converter:

1. Read H5Mota-style project data.
2. Normalize floors, maps, monsters, items, doors, and simple events.
3. Emit route-lab IR JSON.
4. Optionally call the original runtime for route replay verification.

## V1 CLI

```powershell
npm install
npm run build
node dist/cli.js convert --project ..\..\examples\h5mota\Shadow001\raw --difficulty Easy --out ..\..\target\shadow001\Easy.ir.json
```

Supported V1 difficulties are `Easy`, `Normal`, and `Hard` for the `Shadow001` conversion-tower fixture.

Route files can be decoded with:

```powershell
node dist/cli.js decode-route --route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.h5route --project ..\..\examples\h5mota\AnonStory\raw --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json
```

AnonStory route diagnostics:

```powershell
node dist/cli.js trace-route --project ..\..\examples\h5mota\AnonStory\raw --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.trace.json
node dist/cli.js replay-route --project ..\..\examples\h5mota\AnonStory\raw --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.json
```

Focused replay debug snapshots can be emitted with `--debug-actions`:

```powershell
node dist/cli.js replay-route --project ..\..\examples\h5mota\AnonStory\raw --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-90-105.json --debug-actions 90-105
```

The debug block records before/after state for selected trace events, including base stats, real equipment-adjusted stats, inventory, flags, hidden-cell status, and modeled battle damage.

`replay-route` is currently a diagnostic partial evaluator, not an exact runtime replacement.

Official runtime boundary probes can be produced against a running local H5Mota page:

```powershell
node dist/cli.js runtime-probe `
  --url http://127.0.0.1:1055/ `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --end-action 100 `
  --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.runtime-0-100.json
```

This command uses the original browser runtime as the semantic oracle. It starts the game with the route metadata, replays actions `0..endAction`, and records `core.status.hero`, inventory, equipment, flags, replay status, and replay errors. Use it to audit static trace or evaluator changes before trusting optimizer output.

For a sequence of official action boundaries, use:

```powershell
node dist/cli.js runtime-trace `
  --url http://127.0.0.1:1055/ `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --end-action 105 `
  --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.runtime-trace-0-105.json
```

`runtime-trace` records every consumed route action in the requested prefix, including position, stats, inventory, equipment, selected flags, replay counters, and the last route actions recorded by the official runtime. Pass `--include-flags` only for small ranges; full flag dumps are large.

When auditing `trace-route` against `runtime-trace`, compare action-boundary states instead of settled visual states. H5Mota replay can delay `changeFloor` and `fly:` landing until the next replay consumption, and `_replayAction_moveDirectly` coalesces consecutive `move:x:y` actions before executing the last target. The static trace models these rules because otherwise route positions drift even when the decoded route is correct.
