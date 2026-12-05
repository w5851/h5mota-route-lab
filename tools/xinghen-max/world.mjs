// Read the retained release scripts without starting the game UI.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const [runtime, output] = process.argv.slice(2);
if (!runtime || !output) throw new Error('Usage: node world.mjs RUNTIME WORLD.json');

const context = vm.createContext({ main: { floors: {} } });
const sources = {};
for (const file of ['project/project.min.js', 'project/floors.min.js']) {
    const bytes = readFileSync(join(runtime, file));
    sources[file.split('/').at(-1)] = createHash('sha256').update(bytes).digest('hex');
    vm.runInContext(bytes.toString('utf8'), context, { filename: file, timeout: 5000 });
}
function table(name) {
    return Object.entries(context).find(([key]) => key.startsWith(name + '_'))[1];
}

const { firstData, values, flags } = table('data');
const map = table('maps');
const enemies = table('enemys');
const items = table('items');
const { floors } = context.main;
const opening = {};
const regions = {};
const movement = new Set(['fly', 'upFly', 'downFly', 'centerFly', 'jumpShoes',
    'pickaxe', 'earthquake', 'icePickaxe', 'bomb', 'snow']);
const movementTiles = [];
const returnEvents = [];
const movementScripts = [];
const crossBoundary = Object.fromEntries([14, 18, 20, 24, 28, 31, 32].map(f => [f, []]));
const startFloor = 9;
const boundaryFloor = 14;

function visitTree(node, path, inspect) {
    inspect(node, path);
    if (node !== null && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) visitTree(value, [...path, key], inspect);
    }
}
for (const [floorId, floor] of Object.entries(floors)) {
    const number = Number(floorId.slice(3));
    const ids = floor.map.map((row, y) => row.map((code, x) => {
        const id = map[code]?.id ?? (code === 0 ? null : '#' + code);
        if (movement.has(id)) movementTiles.push({ floorId, x, y, id });
        return id;
    }));
    if (number >= startFloor && number <= boundaryFloor) {
        opening[floorId] = {
            ids,
            ratio: floor.item_ratio ?? 1,
            events: floor.events,
            afterBattle: floor.afterBattle,
            afterGetItem: floor.afterGetItem,
            firstArrive: floor.firstArrive,
            defaultPortals: floor.changeFloor,
        };
    }
    if (number >= boundaryFloor && number <= 33) {
        regions[floorId] = {
            ids,
            ratio: floor.item_ratio ?? 1,
            events: floor.events,
            afterBattle: floor.afterBattle,
            afterGetItem: floor.afterGetItem,
            firstArrive: floor.firstArrive,
            defaultPortals: floor.changeFloor,
        };
    }
    if (number < boundaryFloor) continue;
    visitTree(floor, [], (value, path) => {
        if (value?.type === 'changeFloor' && /^fux\d+$/.test(value.floorId)) {
            for (const [cut, crossings] of Object.entries(crossBoundary)) {
                if (number >= Number(cut) && Number(value.floorId.slice(3)) < Number(cut)) {
                    crossings.push({ floorId, path, to: value.floorId });
                }
            }
        }
        if (value?.type === 'changeFloor' && /^fux(?:9|1[0-3])$/.test(value.floorId)) {
            returnEvents.push({ floorId, path, to: value.floorId });
        }
        if (typeof value === 'string' &&
            /(?:core\.(?:changeFloor|flyTo|enableShop|setShopVisited)|(?:item:|['"])(?:fly|upFly|downFly|centerFly|jumpShoes|pickaxe|earthquake|icePickaxe|bomb|snow)\b)/.test(value)) {
            movementScripts.push({ floorId, path, value });
        }
    });
}
writeFileSync(output, JSON.stringify({
    sources, opening, regions, values, flags, firstData, enemies,
    itemEffects: items.itemEffect,
    boundaryAudit: {
        explicitReturnEvents: returnEvents,
        crossBoundary,
        movementTiles,
        movementScripts,
        fux14DefaultPortalTiles: Object.keys(opening.fux14.defaultPortals).map(xy => {
            const [x, y] = xy.split(',').map(Number);
            return { x, y, id: opening.fux14.ids[y][x] };
        }),
    },
}, null, 2) + '\n');
