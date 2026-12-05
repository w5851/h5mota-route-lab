"""Replay and search the opening of Xinghen Normal using the release's world tables."""

from collections import deque
from dataclasses import dataclass, replace
import re


SIZE = 13
AREA = SIZE * SIZE
FLOOR_MIN = 9
FLOOR_EXIT = 14
DIRECTIONS = {"up": (0, -1), "right": (1, 0), "down": (0, 1), "left": (-1, 0)}
KEYS = ("yellowKey", "blueKey", "redKey")
DOORS = ("yellowDoor", "blueDoor", "redDoor")
BOOSTS = {"redPotion": "hp", "bluePotion": "hp", "greenPotion": "hp",
          "yellowPotion": "hp", "redJewel": "atk", "blueJewel": "defense", "greenJewel": "mdef"}


def loc(floor, x, y):
    if isinstance(floor, str):
        floor = int(floor[3:])
    return (floor - FLOOR_MIN) * AREA + y * SIZE + x


def coords(position):
    floor, i = divmod(position, AREA)
    y, x = divmod(i, SIZE)
    return f"fux{FLOOR_MIN + floor}", x, y


def positions(mask):
    while mask:
        bit = mask & -mask
        mask ^= bit
        yield bit.bit_length() - 1


def additive(action, field):
    name = f"status:{field}"
    match = re.fullmatch(rf"\(?{name}\s*\+\s*(\d+)\)?", action["value"])
    if action["type"] != "setValue" or action["name"] != name or match is None:
        raise ValueError(f"Unexpected {field} effect: {action}")
    return int(match[1])


def neighbor(position, direction):
    floor, x, y = coords(position)
    dx, dy = DIRECTIONS[direction]
    if 0 <= x + dx < SIZE and 0 <= y + dy < SIZE:
        return loc(floor, x + dx, y + dy)
    return -1


@dataclass(frozen=True, slots=True)
class State:
    position: int
    hp: int = 100
    atk: int = 1
    defense: int = 0
    mdef: int = 0
    exp: int = 0
    level: int = 1
    keys: tuple = (0, 0, 0)
    counter: int = 0
    cleared: int = 0

    def snapshot(self):
        floor, x, y = coords(self.position)
        return {"floor": floor, "x": x, "y": y, "hp": self.hp, "atk": self.atk,
                "def": self.defense, "mdef": self.mdef, "exp": self.exp, "level": self.level,
                "keys": list(self.keys), "counter11": self.counter}

    def cleared_tiles(self):
        groups = {f"fux{i}": [] for i in range(FLOOR_MIN, FLOOR_EXIT + 1)}
        for p in positions(self.cleared):
            floor, x, y = coords(p)
            groups[floor].append(f"{x},{y}")
        return {floor: sorted(tiles) for floor, tiles in groups.items()}


class Opening:
    def __init__(self, data):
        self.sources = data["sources"]
        self.boundary_audit = data["boundaryAudit"]
        self.tiles = {}
        self.floor = {}
        self.boost = {}
        self.enemies = {}
        self.keys = {}
        self.doors = {}
        self.increment = set()
        self.unlock = {}
        self.portal = {}
        self.adjacent = {}
        self.empty = self.items = self.decisions = 0
        self.book = loc(9, 6, 9)
        self.special_door = loc(11, 6, 4)
        self.exit = loc(13, 6, 2)
        self.landing = loc(14, 6, 10)
        self.hide14 = loc(14, 6, 6)
        self.levels = {}
        level_cap = 8  # Opening EXP including the fux14 script stays below 1200.
        for level, row in enumerate(data["firstData"]["levelUp"][:level_cap]):
            if not level:
                continue
            grants = dict.fromkeys(("hp", "atk", "def"), 0)
            for action in row["action"]:
                if not isinstance(action, dict):
                    continue
                field = action["name"].removeprefix("status:")
                grants[field] += additive(action, field)
            self.levels[level] = (int(row["need"]), grants["hp"], grants["atk"], grants["def"])
        self.entry_exp = [
            additive(action, "experience") for action in data["opening"]["fux14"]["firstArrive"]
            if isinstance(action, dict) and action.get("name") == "status:experience"
        ]
        initial = data["firstData"]
        hero = initial["hero"]
        self.start = State(loc(initial["floorId"], hero["loc"]["x"], hero["loc"]["y"]),
                           hero["hp"], hero["atk"], hero["def"], hero["mdef"], hero["experience"], hero["lv"],
                           tuple(hero["items"]["keys"][key] for key in KEYS))
        for fid, floor in data["opening"].items():
            if fid == "fux14":
                continue
            assert len(floor["ids"]) == SIZE and all(len(row) == SIZE for row in floor["ids"])
            for y, row in enumerate(floor["ids"]):
                for x, tile in enumerate(row):
                    p = loc(fid, x, y)
                    self.tiles[p] = tile
                    self.floor[p] = int(fid[3:])
                    bit = 1 << p
                    if tile == "star":
                        continue
                    self.adjacent[p] = {d: neighbor(p, d) for d in DIRECTIONS}
                    event = floor["events"].get(f"{x},{y}", [])
                    actions = event["data"] if isinstance(event, dict) else event
                    actions = [a for a in actions if isinstance(a, dict) and a["type"] != "comment"]
                    battle = floor["afterBattle"].get(f"{x},{y}", [])
                    if tile is None:
                        self.empty |= bit
                    elif tile in BOOSTS:
                        value = data["values"][tile] * floor["ratio"]
                        self.boost[p] = (BOOSTS[tile], value)
                        self.items |= bit
                    elif tile in KEYS or p == self.book:
                        if tile in KEYS:
                            self.keys[p] = KEYS.index(tile)
                        self.items |= bit
                    elif tile in DOORS:
                        self.doors[p] = DOORS.index(tile)
                        self.decisions |= bit
                    elif (enemy := data["enemies"].get(tile)) is not None:
                        assert enemy["special"] in (0, 1)
                        self.enemies[p] = (enemy["hp"], enemy["atk"], enemy["def"],
                                           enemy["experience"], enemy["special"])
                        self.decisions |= bit
                        before = [a for a in actions if a["type"] == "setValue"]
                        if before or battle:
                            increment, *checks = before + battle
                            assert increment["name"] == "flag:exVar150"
                            assert re.fullmatch(r"flag:exVar150\s*\+\s*1", increment["value"])
                            self.increment.add(p)
                            if checks:
                                check, = checks
                                assert check["true"] == [{"type": "openDoor", "loc": [6, 4]}]
                                assert not check["false"]
                                self.unlock[p] = {"flag:exVar150==13": "eq", "flag:exVar150>=13": "ge"}[check["condition"]]
                    elif p == self.special_door:
                        assert tile == "specialDoor"
                    elif len(actions) == 1 and actions[0]["type"] == "changeFloor":
                        action, = actions
                        self.portal[p] = loc(action["floorId"], *action["loc"])
                    else:
                        raise ValueError(f"Unhandled opening tile {fid} ({x},{y}): {tile}")
        assert self.portal[self.exit] == self.landing
        self.inner_portals = {
            source: target for source, target in self.portal.items() if source != self.exit
        }
        assert all(self.inner_portals.get(q) == p for p, q in self.inner_portals.items())
        self.portal_approaches = {p: self.near(1 << p) for p in self.portal}

    # Shift masks for the four directions without wrapping at floor edges.
    left = sum(1 << loc(f, 0, y) for f in range(FLOOR_MIN, FLOOR_EXIT) for y in range(SIZE))
    right = left << (SIZE - 1)
    top = sum(((1 << SIZE) - 1) << loc(f, 0, 0) for f in range(FLOOR_MIN, FLOOR_EXIT))
    bottom = top << (SIZE * (SIZE - 1))

    @classmethod
    def near(cls, mask):
        return (((mask & ~cls.left) >> 1) | ((mask & ~cls.right) << 1)
                | ((mask & ~cls.top) >> SIZE) | ((mask & ~cls.bottom) << SIZE))

    def damage(self, position, atk, defense, mdef):
        hp, enemy_atk, enemy_def, _, first = self.enemies[position]
        hit = atk - enemy_def
        if hit <= 0:
            return None
        turns = (hp + hit - 1) // hit
        return max(0, max(0, enemy_atk - defense) * (turns - 1 + first) - mdef)

    def add_exp(self, s, exp):
        s = replace(s, exp=s.exp + exp)
        while s.level in self.levels and s.exp >= self.levels[s.level][0]:
            _, hp, atk, defense = self.levels[s.level]
            s = replace(s, level=s.level + 1, hp=s.hp + hp, atk=s.atk + atk, defense=s.defense + defense)
        if s.level > 7:
            raise ValueError("Opening exceeded modeled level range")
        return s

    def consume(self, s, p):
        """Apply one attempted entry into an adjacent tile."""
        if p < 0 or p not in self.adjacent:
            return s
        bit = 1 << p
        if (self.empty | s.cleared) & bit:
            return replace(s, position=p)
        if p in self.portal:
            s = replace(s, position=self.portal[p])
            if p == self.exit:
                for exp in self.entry_exp:
                    s = self.add_exp(s, exp)
                s = replace(s, cleared=s.cleared | (1 << self.hide14))
            return s
        cleared = s.cleared | bit
        if bit & self.items:
            s = replace(s, position=p, cleared=cleared)
            if p in self.boost:
                attribute, delta = self.boost[p]
                return replace(s, **{attribute: getattr(s, attribute) + delta})
            if p in self.keys:
                k = self.keys[p]
                return replace(s, keys=tuple(n + (i == k) for i, n in enumerate(s.keys)))
            return s
        if p in self.doors:
            k = self.doors[p]
            if s.keys[k]:
                return replace(s, cleared=cleared,
                               keys=tuple(n - (i == k) for i, n in enumerate(s.keys)))
        if p in self.enemies:
            cost = self.damage(p, s.atk, s.defense, s.mdef)
            if cost is None or cost >= s.hp:
                # Scripted battles are forced. An ordinary bump just fails.
                return None if p in self.script_battles else s
            counter = s.counter + (p in self.increment)
            check = self.unlock.get(p)
            if (check == "eq" and counter == 13) or (check == "ge" and counter >= 13):
                cleared |= 1 << self.special_door
            return self.add_exp(replace(s, hp=s.hp - cost, counter=counter, cleared=cleared),
                                self.enemies[p][3])
        return s

    script_battles = frozenset((loc(9, 6, 7), loc(10, 6, 4), loc(12, 4, 6), loc(12, 6, 6)))

    def step(self, s, action):
        if action in DIRECTIONS:
            return self.consume(s, self.adjacent[s.position][action])
        if action == "turn" or action in {f"turn:{d}" for d in DIRECTIONS}:
            return s
        if action.startswith("move:"):
            _, x, y = action.split(":")
            p = loc(coords(s.position)[0], int(x), int(y))
            free = self.empty | s.cleared
            if p != s.position and not (self.reach(s.position, free, False) & (1 << p)):
                raise ValueError(f"Invalid direct move to {coords(p)}")
            return replace(s, position=p)
        raise ValueError(f"Unexpected opening action {action!r}")

    def reach(self, start, free, across=True, return_via_items=False, *, skip=0):
        seen = front = 1 << start
        safe_landing = free | (self.items & ~skip if return_via_items else 0)
        portals = [(self.portal_approaches[p], 1 << q) for p, q in self.inner_portals.items()
                   if safe_landing & self.portal_approaches[q]] if across else []
        while front:
            nxt = self.near(front)
            reached = nxt & free
            for approaches, landing in portals:
                if front & approaches:
                    reached |= landing
            front = reached & ~seen
            seen |= front
        return seen

    def boundary(self, s, region):
        active = self.near(region) & self.decisions & ~s.cleared
        free = self.empty | s.cleared
        for p in self.portal:
            if region & self.portal_approaches[p]:
                if p == self.exit or not free & self.portal_approaches[self.portal[p]]:
                    active |= 1 << p
        return active

    def materialize(self, s, target, *, compress=True):
        """Reach a tile from its approach; a portal landing itself consumes no input."""
        queue = deque([(s.position, ())])
        seen = {s.position}
        free = self.empty | s.cleared
        while queue:
            here, route = queue.popleft()
            for direction, nxt in self.adjacent[here].items():
                if nxt == target:
                    if compress and len(route) > 1 and self.reach(s.position, free, False) & (1 << here):
                        _, x, y = coords(here)
                        route = (f"move:{x}:{y}",)
                    return self.consume(replace(s, position=here), target), (*route, direction)
                p = self.portal.get(nxt, nxt)
                if nxt != self.exit and p not in seen and (nxt in self.inner_portals or
                                                          (nxt >= 0 and free & (1 << nxt))):
                    seen.add(p)
                    queue.append((p, (*route, direction)))
        raise ValueError(f"{coords(s.position)} cannot reach {coords(target)}")

    def collect(self, s, targets=(), *, skip=0):
        """Collect additive items in the region with a return path from the current location."""
        while True:
            region = self.reach(s.position, self.empty | s.cleared, return_via_items=True, skip=skip)
            available = self.near(region) & self.items & ~s.cleared & ~skip
            if not available:
                return s, targets, region
            for p in positions(available):
                s = self.consume(s, p)
                targets += (p,)

    def calibrate(self, trace):
        """Compare every input's state and its engine events through the first exit."""
        s = self.start
        heading = "up"
        events = {}
        for event in trace["events"]:
            if event["index"] >= 0:
                events.setdefault(event["index"], []).append(event)
        decision_order, steps, arrivals = [], [], {}
        for i, row in enumerate(trace["input"]):
            if row["floor"] == "fux14":
                break
            if row["index"] != i:
                raise ValueError(f"Nonconsecutive replay input at {i}")
            self.compare(s, row, i)
            if heading != row["direction"]:
                raise ValueError(f"{i}: model facing {heading}, engine facing {row['direction']}")
            if row["floor"] not in arrivals:
                arrivals[row["floor"]] = s.snapshot()
                native = trace.get("firstArrivals", {}).get(row["floor"])
                if native is not None and native["cleared"] != s.cleared_tiles():
                    raise ValueError(f"{i}: cleared tiles differ on first arrival at {row['floor']}")
            action = row["action"]
            nxt = self.step(s, action)
            if nxt is None:
                raise ValueError(f"{i}: a scripted battle is lethal in the model")
            if action in DIRECTIONS:
                heading = action
            elif action == "turn":
                cycle = list(DIRECTIONS)
                heading = cycle[(cycle.index(heading) + 1) % len(cycle)]
            elif action.startswith("turn:"):
                heading = action.split(":")[1]
            added = nxt.cleared & ~s.cleared
            for event in events.get(i, []):
                if event["type"] == "floor":
                    if coords(nxt.position)[0] != event["to"]:
                        raise ValueError(f"{i}: incorrect floor transition")
                    continue
                p = self.adjacent[s.position][action]
                if event.get("tx") is not None:
                    p = loc(event["floor"], event["tx"], event["ty"])
                if event["type"] == "battle":
                    if self.tiles[p] != event["id"] or self.damage(p, s.atk, s.defense, s.mdef) != event["damage"]:
                        raise ValueError(f"{i}: incorrect battle at {coords(p)}")
                elif event["type"] == "pickup" and self.tiles[p] != event["id"]:
                    raise ValueError(f"{i}: incorrect pickup at {coords(p)}")
                elif event["type"] == "door" and not (added & (1 << p)):
                    if p not in self.doors or s.keys[self.doors[p]] != 0:
                        raise ValueError(f"{i}: door attempt did not have the expected outcome")
                    continue
                if not (added & (1 << p)):
                    raise ValueError(f"{i}: engine removed {coords(p)}, model did not")
                added ^= 1 << p
            if added & ~(1 << self.hide14):
                raise ValueError(f"{i}: model removed unobserved tiles")
            decision_order.extend(positions((nxt.cleared & ~s.cleared) & self.decisions))
            s = nxt
            steps.append(action)
        final = trace.get("firstArrivals", {}).get("fux14") or trace.get("finish") or trace["input"][len(steps)]
        self.compare(s, final, len(steps))
        if final.get("cleared") is not None and final["cleared"] != s.cleared_tiles():
            raise ValueError("Cleared tiles differ at fux14")
        return s, decision_order, steps, arrivals

    @staticmethod
    def compare(s, row, index):
        mismatches = {k: {"model": v, "engine": row.get(k)}
                      for k, v in s.snapshot().items() if row.get(k) != v}
        if mismatches:
            raise ValueError(f"Input {index}: {mismatches}")
