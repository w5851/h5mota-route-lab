// Search fux9-fux13 after contracting the additive pickups into rooms.
#include <algorithm>
#include <array>
#include <bit>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <map>
#include <stdexcept>
#include <tuple>
#include <unordered_map>
#include <vector>

using Mask = __uint128_t;

static Mask bit(int i) {
    return Mask{1} << i;
}

static int pop_index(Mask& mask) {
    auto low = static_cast<uint64_t>(mask);
    int index = low ? std::countr_zero(low) : 64 + std::countr_zero(static_cast<uint64_t>(mask >> 64));
    mask &= mask - 1;
    return index;
}

struct MaskHash {
    size_t operator()(Mask mask) const {
        auto mix = [](uint64_t x) {
            x ^= x >> 30;
            x *= UINT64_C(0xbf58476d1ce4e5b9);
            x ^= x >> 27;
            x *= UINT64_C(0x94d049bb133111eb);
            return x ^ (x >> 31);
        };
        return mix(static_cast<uint64_t>(mask)) ^ std::rotl(mix(static_cast<uint64_t>(mask >> 64)), 29);
    }
};

struct Hero {
    int hp{}, atk{}, defense{}, mdef{}, exp{}, level{1}, counter{};
    std::array<int, 3> keys{};

    friend std::istream& operator>>(std::istream& in, Hero& hero) {
        return in >> hero.hp >> hero.atk >> hero.defense >> hero.mdef
                  >> hero.keys[0] >> hero.keys[1] >> hero.keys[2];
    }

    friend std::ostream& operator<<(std::ostream& out, const Hero& hero) {
        return out << hero.hp << ' ' << hero.atk << ' ' << hero.defense << ' ' << hero.mdef
                   << ' ' << hero.exp << ' ' << hero.level << ' ' << hero.keys[0]
                   << ' ' << hero.keys[1] << ' ' << hero.keys[2] << ' ' << hero.counter;
    }
};

static void read_mask(std::istream& in, Mask& mask, int limit) {
    int count;
    if (!(in >> count) || count < 0 || count > limit) throw std::runtime_error("Invalid adjacency count");
    for (int i = 0; i < count; ++i) {
        int index;
        in >> index;
        if (index < 0 || index >= limit) {
            throw std::runtime_error("Invalid graph index");
        }
        mask |= bit(index);
    }
}

struct Room {
    Hero gains;
    Mask adjacent{};
};

struct Decision {
    int position{}, key{}, hp{}, atk{}, defense{}, exp{}, first{}, increment{}, unlock{};
    char type{};
    Mask adjacent{}, rooms{};
};

struct Level {
    int exp, hp, atk, defense;
};

struct SearchState {
    Mask cleared{}, rooms{}, available{};
    Hero hero;
    uint32_t path{};
    int incoming{-1};
};

struct Path {
    uint32_t parent;
    int position;
};

class Search {
public:
    explicit Search(std::istream& in) {
        int decision_count, room_count, level_count;
        in >> decision_count >> room_count >> start_room >> special_door >> exit
           >> baseline.hp >> baseline.atk >> baseline.defense >> baseline.mdef >> baseline.exp
           >> baseline.keys[0] >> baseline.keys[1] >> baseline.keys[2] >> baseline.counter;
        in >> start >> start.exp >> start.level >> start.counter >> arrival_exp >> level_count;
        if (!in || decision_count <= 0 || room_count <= 0 || decision_count > 128 || room_count > 128) {
            throw std::runtime_error("Invalid graph size");
        }
        levels.resize(level_count);
        for (auto& level : levels) {
            in >> level.exp >> level.hp >> level.atk >> level.defense;
        }
        rooms.resize(room_count);
        for (auto& room : rooms) {
            in >> room.gains;
            read_mask(in, room.adjacent, decision_count);
        }
        decisions.resize(decision_count);
        for (int i = 0; i < decision_count; ++i) {
            auto& d = decisions[i];
            in >> d.position >> d.type >> d.key >> d.hp >> d.atk >> d.defense >> d.exp
               >> d.first >> d.increment >> d.unlock;
            read_mask(in, d.adjacent, decision_count);
            read_mask(in, d.rooms, room_count);
            if (d.unlock) triggers |= bit(i);
            if (d.unlock == 2) late_triggers |= bit(i);
        }
        if (!in) throw std::runtime_error("Incomplete graph");
    }

    void run(size_t width, size_t state_cap, bool project, std::ostream& witnesses) {
        std::vector<SearchState> current(1);
        current.front().hero = start;
        add_rooms(current.front(), bit(start_room));
        std::unordered_map<Mask, size_t, MaskHash> index;
        std::vector<SearchState> next;
        std::unordered_map<Mask, std::pair<Hero, uint32_t>, MaskHash> ends;
        using Signature = std::tuple<int, int, int, int, int, int, std::array<int, 3>>;
        std::map<Signature, std::pair<Hero, uint32_t>> projected;
        size_t expanded = 0, generated = 0, duplicate = 0, truncated = 0;
        size_t peak_layer = 1, exit_visits = 0;
        bool cap_hit = false;
        for (int depth = 0; !current.empty() && !cap_hit; ++depth) {
            index.clear();
            next.clear();
            for (const auto& s : current) {
                ++expanded;
                Mask options = s.available & ~s.cleared;
                while (options) {
                    int k = pop_index(options);
                    const auto& d = decisions[k];
                    if (d.type == 's') continue;
                    if (d.type == 'x') {
                        Hero end = s.hero;
                        add_exp(end, arrival_exp);
                        ++exit_visits;
                        auto keep = [&](auto& table, const auto& key) {
                            auto [it, fresh] = table.try_emplace(key, end, s.path);
                            if (!fresh && end.hp > it->second.first.hp) it->second = {end, s.path};
                        };
                        if (project) keep(projected, Signature{end.atk, end.defense, end.mdef, end.exp,
                                                             end.level, end.counter, end.keys});
                        else keep(ends, s.cleared);
                        continue;
                    }
                    auto n = s;
                    if (!enter(n, k)) continue;
                    ++generated;
                    auto [it, fresh] = index.try_emplace(n.cleared, next.size());
                    if (!fresh && n.hero.hp <= next[it->second].hero.hp) {
                        ++duplicate;
                        continue;
                    }
                    if (fresh && next.size() >= state_cap) {
                        cap_hit = true;
                        break;
                    }
                    n.incoming = d.position;
                    if (fresh) next.push_back(n);
                    else next[it->second] = n;
                }
                if (cap_hit) break;
            }
            peak_layer = std::max(peak_layer, next.size());
            if (width && next.size() > width) {
                truncated += next.size() - width;
                std::nth_element(next.begin(), next.begin() + width, next.end(),
                                 [](const auto& a, const auto& b) { return rank(a.hero) > rank(b.hero); });
                next.resize(width);
            }
            if (depth % 5 == 0 || cap_hit || next.empty()) {
                std::cout << "depth=" << depth << " expanded=" << expanded << " next=" << next.size()
                          << " exits=" << ends.size() + projected.size() << '\n' << std::flush;
            }
            for (auto& n : next) n.path = add_path(n.path, n.incoming);
            current.swap(next);
        }
        int best_hp = 0;
        auto write = [&](const auto& item) {
            const auto& [hero, path] = item;
            best_hp = std::max(best_hp, hero.hp);
            witnesses << hero;
            std::vector<int> sequence;
            for (uint32_t p = path; p; p = paths[p].parent) {
                sequence.push_back(paths[p].position);
            }
            for (auto it = sequence.rbegin(); it != sequence.rend(); ++it) {
                witnesses << ' ' << *it;
            }
            witnesses << ' ' << decisions[exit].position << '\n';
        };
        for (const auto& [_, item] : ends) write(item);
        for (const auto& [_, item] : projected) write(item);
        std::cout << "{\"expanded\":" << expanded << ",\"generated\":" << generated
                  << ",\"deduplicated\":" << duplicate << ",\"truncated\":" << truncated
                  << ",\"stateCapHit\":" << (cap_hit ? "true" : "false") << ",\"exits\":" << ends.size() + projected.size()
                  << ",\"exitVisits\":" << exit_visits << ",\"peakLayer\":" << peak_layer
                  << ",\"bestHp\":" << best_hp << "}\n";
    }

private:
    static int rank(const Hero& hero) {
        return 5 * hero.hp + 375 * hero.atk + 425 * hero.defense + 150 * hero.mdef
               + 150 * hero.keys[0] + 125 * hero.keys[1] + 7 * hero.exp;
    }

    void add_exp(Hero& hero, int delta) const {
        hero.exp += delta;
        while (hero.level <= static_cast<int>(levels.size()) && hero.exp >= levels[hero.level - 1].exp) {
            const auto& level = levels[hero.level - 1];
            ++hero.level;
            hero.hp += level.hp;
            hero.atk += level.atk;
            hero.defense += level.defense;
        }
    }

    void add_rooms(SearchState& state, Mask room_mask) const {
        room_mask &= ~state.rooms;
        state.rooms |= room_mask;
        while (room_mask) {
            const auto& room = rooms[pop_index(room_mask)];
            state.available |= room.adjacent;
            state.hero.hp += room.gains.hp;
            state.hero.atk += room.gains.atk;
            state.hero.defense += room.gains.defense;
            state.hero.mdef += room.gains.mdef;
            for (int k = 0; k < 3; ++k) state.hero.keys[k] += room.gains.keys[k];
        }
    }

    void clear(SearchState& state, int k) const {
        state.cleared |= bit(k);
        state.available |= decisions[k].adjacent;
        add_rooms(state, decisions[k].rooms);
    }

    bool enter(SearchState& state, int k) const {
        const auto& d = decisions[k];
        auto& hero = state.hero;
        if (d.type == 'd') {
            if (hero.keys[d.key] == 0) return false;
            --hero.keys[d.key];
        } else if (d.type == 'm') {
            int hit = hero.atk - d.defense;
            if (hit <= 0) return false;
            int turns = (d.hp + hit - 1) / hit;
            int damage = std::max(0, (turns - 1 + d.first) * std::max(0, d.atk - hero.defense) - hero.mdef);
            if (damage >= hero.hp) return false;
            hero.hp -= damage;
            add_exp(hero, d.exp);
            hero.counter += d.increment;
            if (special_door >= 0 && ((d.unlock == 1 && hero.counter == 13) || (d.unlock == 2 && hero.counter >= 13))) {
                clear(state, special_door);
            }
        } else {
            throw std::runtime_error("Unexpected decision type");
        }
        clear(state, k);
        const Mask remaining_triggers = (hero.counter >= 13 ? late_triggers : triggers) & ~state.cleared;
        if (special_door >= 0 && !(state.cleared & bit(special_door)) && !remaining_triggers) return false;
        return true;
    }

    uint32_t add_path(uint32_t parent, int position) {
        if (paths.size() >= std::numeric_limits<uint32_t>::max()) {
            throw std::runtime_error("Path table exhausted");
        }
        paths.push_back({parent, position});
        return static_cast<uint32_t>(paths.size() - 1);
    }

    int start_room{}, special_door{}, exit{}, arrival_exp{};
    Hero start, baseline;
    Mask triggers{}, late_triggers{};
    std::vector<Room> rooms;
    std::vector<Decision> decisions;
    std::vector<Level> levels;
    std::vector<Path> paths{{0, -1}};
};

int main(int argc, char** argv) {
    if (argc != 5 && argc != 6) {
        std::cerr << "Usage: frontier.exe REGION.graph EXITS.txt WIDTH MAX_STATES [--project]\n";
        return 2;
    }
    try {
        std::ifstream graph(argv[1]);
        std::ofstream result(argv[2]);
        if (!graph || !result) throw std::runtime_error("Could not open graph or result file");
        bool project = argc == 6 && std::string(argv[5]) == "--project";
        if (argc == 6 && !project) throw std::runtime_error("Unexpected search option");
        Search(graph).run(std::stoull(argv[3]), std::stoull(argv[4]), project, result);
        if (!result) throw std::runtime_error("Failed to write exit witnesses");
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
