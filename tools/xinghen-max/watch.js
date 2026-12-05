({speed, captureOpening = false}) => {
    const trace = window.xinghenReplay = {
        win: null, loss: null, error: null, finish: null, settlement: null,
        input: [], events: [], confirms: [], keyArea: []
    };
    if (captureOpening) trace.firstArrivals = {};
    const index = () => core.status.replay.totalList.length - core.status.replay.toReplay.length;
    const snap = () => {
        const {hero, floorId, hard, event, replay} = core.status;
        return {
            floor: floorId, x: hero.loc.x, y: hero.loc.y, direction: hero.loc.direction,
            hp: hero.hp, atk: hero.atk, def: hero.def, mdef: hero.mdef,
            exp: hero.experience, level: hero.lv, equipment: [...hero.equipment],
            keys: ['yellowKey', 'blueKey', 'redKey'].map(id => core.itemCount(id)),
            cooldown: [hero.flags.cd1, hero.flags.cd2, hero.flags.cd3, hero.flags.cd5],
            ready: ['500', '600'].map((id, i) => core.hasItem(id) ? Math.min([3, 5][i], hero.flags[`cd${i+1}`]) : -1),
            skill: hero.flags.yxfz, skillPower: hero.flags.load1,
            counter11: hero.flags.exVar150, hard, event: event?.id,
            remaining: replay.toReplay.length
        };
    };
    window.xinghenSnapshot = snap;
    const opening = (state) => {
        if (!captureOpening || !state.floor || trace.firstArrivals[state.floor]) return;
        const {hero, maps} = core.status;
        const cleared = {};
        const n = Math.min(31, Number(state.floor.slice(3)));
        for (let i = 9; i <= Math.max(n, 14); ++i) {
            const f = `fux${i}`;
            const present = new Set(maps[f].blocks.filter(b => !b.disable).map(b => `${b.x},${b.y}`));
            cleared[f] = core.initStatus.maps[f].blocks.filter(b => !b.disable && !present.has(`${b.x},${b.y}`))
                .map(b => `${b.x},${b.y}`).sort();
        }
        trace.firstArrivals[state.floor] = {index: index(), ...state, flyRange: [...hero.flyRange],
            items: core.clone(hero.items), flags: core.clone(hero.flags), money: hero.money, mana: hero.mana, cleared};
    };
    const observe = (obj, name, before, after) => {
        const original = obj[name];
        if (typeof original !== 'function') throw new Error(`Missing hook ${name}`);
        obj[name] = function (...args) {
            const value = before?.(...args);
            const result = original.apply(this, args);
            after?.(value, result, args);
            return result;
        };
    };
    const log = (type, details) => {
        if (core.isReplaying()) trace.events.push({type, index: index() - 1, ...snap(), ...details});
    };
    trace.initialKeyTile = {staticId: core.floors.fux25.map[7][6], id: core.initStatus.maps.fux25.blocks
        .find(block => block.x === 6 && block.y === 7)?.event?.id};
    observe(core.control, 'replay', () => {
        const r = core.status.replay;
        if (!r.replaying || r.pausing || r.animate) return;
        if (speed !== 1) r.speed = speed;
        const state = snap();
        opening(state);
        if (r.toReplay.length === 0) {
            trace.finish ??= state;
        } else {
            const action = r.toReplay[0];
            const step = core.utils.scan[action];
            const target = step ? core.getBlockId(state.x + step.x, state.y + step.y) : undefined;
            const i = index();
            trace.input.push({index: i, action, ...state, target});
        }
    });
    for (const name of ['hideBlock', 'removeBlock']) {
        observe(core.maps, name, (x, y, floor) => {
            const where = floor || core.status.floorId;
            if (x !== 6 || y !== 7 || !['fux23', 'fux24', 'fux25'].includes(where)) return;
            const block = core.getBlock(x, y, where, true)?.block;
            trace.keyArea.push({name, where, x, y, id: block?.event?.id ?? null, index: index() - 1,
                elapsed: performance.now(), trigger: new Error().stack.split('\n').slice(2, 6)});
        });
    }
    observe(core.control, 'moveDirectly', (tx, ty) => {
        if (!core.isReplaying()) return;
        return {index: index() - 1, action: `move:${tx}:${ty}`, target: core.getBlockId(tx, ty), ...snap()};
    }, (before, success) => {
        if (before && !success) trace.error ??= before;
    });
    observe(core.events, 'changeFloor', (to, stair, loc) => log('floor', {to, stair, loc: loc && {...loc}}));
    observe(core.events, 'getItem', (id, amount, tx, ty) => log('pickup', {id, amount, tx, ty}));
    observe(core.events, 'openDoor', (id, tx, ty, needKey) => log('door', {tx, ty, id, needKey}));
    observe(core.events.eventdata, 'afterBattle', (id, tx, ty) => {
        log('battle', {id, tx, ty, damage: core.enemys.getDamage(id, tx, ty)});
    });
    observe(core.items, 'useItem', id => log('item', {id}));
    observe(core.events, 'win', (reason, norank) => { trace.win = {reason, norank: !!norank, ...snap()}; });
    observe(core.events, 'lose', reason => { trace.loss = {reason, ...snap()}; });
    observe(core.ui, 'drawConfirmBox', line => {
        trace.confirms.push({line, index: index(), ...snap()});
    });
    observe(core, 'drawText', lines => {
        if (!trace.win) return;
        for (const line of Array.isArray(lines) ? lines : [lines]) {
            if (typeof line === 'string' && /分数|成绩/.test(line)) {
                trace.settlement = {line, ...snap()};
            }
        }
    });
};
