# AnonStory: 一日登天！

User-provided H5Mota sample used as a complex-tower reconnaissance and rejection-control fixture.

## Source

- Local archive supplied by the user: `<local-archive>\AnonStory.zip`
- Archive root: `Fin 一日登天！`
- Local editor observed at: `http://127.0.0.1:1055/editor.html`

## Local Files

Downloaded/extracted fixture files are intentionally git-ignored:

- `raw/`: extracted project files used by adapter reconnaissance.
- `AnonStory.zip`: local archive copy.

Do not commit the downloaded tower package or extracted assets unless redistribution permission is confirmed.

## Observed Structure

- `main.js` sets `useCompress = false`, so uncompressed `project/*.js` and `project/floors/*.js` are the working source.
- `data.firstData.name = "AnonStory"`.
- `data.firstData.title = "一日登天！"`.
- `data.firstData.version = "Ver 2.10.3"`.
- Active floors from `data.main.floorIds`: 111.
- Enemy definitions: 274.
- Item definitions: 191.
- First main partition from `data.main.floorPartitions`: `MT0` through `MT25`.

## MT0-MT25 First Partition

The first partition contains 25 active floors because there is no active `MT1`.

- `MT0..MT7`: 公园 1-7 区.
- `MT8..MT15`: 街道 1-7 区, with `MT10` as `LiveHouse RiNG`.
- `MT16..MT25`: 后山 1-10 区.

The floors form a mostly linear chain through `:before` / `:next` stair links. This makes the first partition a better candidate for staged deterministic simulation than for the Shadow001 pure-conversion assignment solver.

## Route-Lab Relevance

AnonStory is not a pure conversion benchmark:

- Its special 21 keeps the normal "退化" meaning: battle-after stat decrease.
- The only placed special-21 regions are not freely sortable conversion sets.
- Early floors use ordinary items, stairs, events, shops/NPC-like interactions, doors, and many custom enemy specials.

Use this sample to design scanner output, event-support triage, and staged simulation contracts before attempting full route optimization.

## Route Fixtures

- `routes/AnonStory_20260528204550.h5route`: user-provided route file, git-ignored.
- `routes/AnonStory_20260528204550.decoded.json`: decoded route action list.
- `routes/README.md`: route metadata, observed equipment/shop order, and score target.
