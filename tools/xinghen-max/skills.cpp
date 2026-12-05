// Search the connected region. Optional potions and a fixed combat order can
// refine skill timing without branching over every enemy and potion together.
#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <map>
#include <stdexcept>
#include <unordered_map>
#include <vector>

using Mask = __uint128_t;
Mask bit(int i) { return Mask{1} << i; }
int pop(Mask& m) {
    auto low = static_cast<uint64_t>(m);
    int i = low ? std::countr_zero(low) : 64 + std::countr_zero(static_cast<uint64_t>(m >> 64));
    m &= m - 1;
    return i;
}
int count(Mask m) {
    return std::popcount(static_cast<uint64_t>(m)) + std::popcount(static_cast<uint64_t>(m >> 64));
}
uint64_t mix(uint64_t x) {
    x = (x ^ (x >> 30)) * UINT64_C(0xbf58476d1ce4e5b9);
    x = (x ^ (x >> 27)) * UINT64_C(0x94d049bb133111eb);
    return x ^ (x >> 31);
}
Mask mask(std::istream& in, int limit) {
    int count;
    if (!(in >> count) || count < 0 || count > limit) throw std::runtime_error("Invalid graph edge count");
    Mask m = 0;
    for (int i = 0; i < count; ++i) {
        int p;
        if (!(in >> p) || p < 0 || p >= limit) throw std::runtime_error("Invalid graph edge");
        m |= bit(p);
    }
    return m;
}
using Resources = std::array<int, 7>;
struct Hero {
    Resources h{};  // HP, ATK, DEF, MDEF, yellow, blue, red
    int exp{}, level{}, c1{-1}, c2{-1}, weapon{}, kills{}, achievement{};
    auto signature() const {
        auto t = h;
        t[0] = 0;
        return std::tuple{t, exp, level, c1, c2, weapon, kills, achievement};
    }
};
struct Room { Resources gain{}; Mask edges{}; };
struct Node {
    char kind{};
    int pos{}, hp{}, atk{}, def{}, exp{}, special{}, key{};
    Mask edges{}, rooms{};

    int damage(const Hero& h, double power, bool relax) const {
        const int base_hit = h.h[1] - def;
        const double hit = double(h.h[1]) + power - def;
        if (hit <= 0) return -1;
        const int per = std::max(0, atk - h.h[2]) * ((special & 4) ? 2 : 1);
        const auto base = [&](int64_t turns) {
            return std::max(int64_t{0}, (turns - 1 + (special & 1)) * per - h.h[3]);
        };
        constexpr int too_much = std::numeric_limits<int>::max();
        if (!relax) {
            double cost = base(static_cast<int64_t>(std::ceil(hp / hit))) + power;
            return cost >= too_much ? too_much : static_cast<int>(std::floor(cost));
        }
        // Allow any locked bonus from zero through 3% of current HP. For each
        // possible number of turns, the cheapest bonus is at the turn breakpoint.
        // Bias exact integer breakpoints downward to cover JS floating point.
        constexpr double slack = 1e-9;
        int64_t best = too_much;
        int64_t turns = static_cast<int64_t>(std::ceil(hp / (hit + slack)));
        const auto last = base_hit > 0 ? static_cast<int64_t>(std::ceil(double(hp) / base_hit))
                                       : std::numeric_limits<int64_t>::max();
        if (!per) return std::max(0, -base_hit);
        for (; turns <= last && base(turns) < best; ++turns) {
            const double bonus = std::max(0.0, double(hp) / turns - base_hit - slack);
            best = std::min(best, base(turns) + static_cast<int64_t>(std::floor(bonus)));
        }
        return static_cast<int>(best);
    }
};
struct Level { int need, hp, atk, def, skill; };
struct State {
    Mask cleared{}, rooms{}, reachable{};
    Hero hero;
    uint64_t coarse{};
    int fresh{}, locked{}, potion_hp{};
    uint32_t path{};
    int action{-1};
};
struct Key {
    Mask cleared;
    int fresh, cd, locked;
    bool operator==(const Key&) const = default;
};
struct Hash {
    size_t operator()(const Key& k) const {
        return mix(static_cast<uint64_t>(k.cleared)) ^ std::rotl(mix(k.cleared >> 64), 29)
               ^ mix((static_cast<uint64_t>(k.fresh) * 128 + k.cd) << 32 | static_cast<unsigned>(k.locked));
    }
};
int heal(int hp) { return static_cast<int>(std::floor(hp + std::min(hp * 0.2, 20000000.0))); }
bool is_battle(const Node& d) { return d.kind == 'm' || d.kind == 'b'; }
constexpr int impossible = std::numeric_limits<int>::max();

struct GoalBand {
    std::array<int, 24> high{}, need;
    int potion_hp{};
    GoalBand() { need.fill(impossible); }
};
using GoalLayer = std::unordered_map<uint64_t, GoalBand>;

class Search {
public:
    Search(std::istream& in, bool relax_power, bool carry_skill, std::istream* guide)
        : relax_power(relax_power), carry_skill(carry_skill) {
        int n, m, lv;
        in >> n >> m >> root >> section >> exit >> extra_exp >> lv;
        if (!in || n < 1 || m < 1 || n > 128 || m > 128 || root < 0 || root >= m || exit < 0 || exit >= n || lv < 1)
            throw std::runtime_error("Invalid header");
        for (int& v : start.h) in >> v;
        in >> start.exp >> start.level >> start.c1 >> start.c2 >> start.weapon >> start.kills >> start.achievement;
        levels.resize(lv);
        for (auto& l : levels) in >> l.need >> l.hp >> l.atk >> l.def >> l.skill;
        rooms.resize(m);
        for (auto& r : rooms) {
            for (int& v : r.gain) in >> v;
            r.edges = mask(in, n);
            if (r.gain[0]) hp_rooms |= bit(int(&r - rooms.data()));
        }
        nodes.resize(n);
        for (auto& d : nodes) {
            in >> d.pos >> d.kind >> d.key >> d.hp >> d.atk >> d.def >> d.exp >> d.special;
            d.edges = mask(in, n);
            d.rooms = mask(in, m);
            if (d.kind == 'p') potions |= bit(int(&d - nodes.data()));
        }
        if (!in) throw std::runtime_error("Incomplete graph");
        if (guide) {
            int pos;
            Mask seen = 0;
            while (*guide >> pos) {
                auto d = std::find_if(nodes.begin(), nodes.end(), [=](const Node& x) { return x.pos == pos; });
                int k = int(d - nodes.begin());
                if (d == nodes.end() || d->kind == 'p' || seen & bit(k))
                    throw std::runtime_error("Invalid or repeated guided interaction");
                seen |= bit(k);
                order.push_back(k);
            }
            if (!guide->eof() || order.empty() || order.back() != exit)
                throw std::runtime_error("The order must end at the region exit");
        }
    }

    void run(size_t width, size_t cap, std::ostream& out) {
        std::vector<State> current(1), next;
        current[0].hero = start;
        add_rooms(current[0], bit(root));
        std::unordered_map<Key, size_t, Hash> labels;
        std::map<decltype(Hero{}.signature()), std::pair<Hero, uint32_t>> exits;
        size_t expanded = 0, tries = 0, truncated = 0, peak = 0, exit_visits = 0;
        bool cap_hit = false;
        for (int depth = 0; !current.empty() && !cap_hit; ++depth) {
            next.clear();
            labels.clear();
            for (const State& s : current) {
                ++expanded;
                Mask options = s.reachable & ~s.cleared;
                if (!order.empty()) options &= potions | bit(order.at(depth - count(s.cleared & potions)));
                while (options) {
                    const int k = pop(options);
                    const auto& d = nodes[k];
                    const bool battle = is_battle(d);
                    const bool lock = !s.locked && s.hero.c1 == 3 && (battle || (carry_skill && k != exit
                        && (d.kind == 'p' || ((d.rooms & ~s.rooms & hp_rooms) != 0))));
                    for (int heal_at = 0; heal_at <= (!s.locked && s.hero.c2 == 5 && (battle || k == exit || lock) ? 2 : 0); ++heal_at) {
                        if (relax_power && heal_at == 1) continue;
                        if (heal_at == 1 && !s.fresh) continue;
                        for (int skill_at = 0; skill_at <= (lock ? 2 : 0); ++skill_at) {
                            if (relax_power && skill_at == 1) continue;
                            if (skill_at == 1 && (!s.fresh || heal_at == 2)) continue;
                            if (heal_at && !battle && k != exit && !skill_at) continue;
                            if (s.locked && k == exit && !battle) continue;
                            ++tries;
                            State n = s;
                            auto& h = n.hero;
                            int initial = h.h[0] - s.fresh;
                            if (heal_at == 1) initial = heal(initial);
                            h.h[0] = initial + s.fresh;
                            if (heal_at == 2) h.h[0] = heal(h.h[0]);
                            if (heal_at) h.c2 = 0;
                            if (skill_at) n.locked = skill_at == 1 ? initial : h.h[0];
                            const double power = n.locked * 0.03;
                            n.action = d.pos * 9 + heal_at * 3 + skill_at;
                            n.fresh = 0;
                            if (battle) {
                                int damage = d.damage(h, power, relax_power && skill_at);
                                if (damage < 0) continue;
                                if (damage >= h.h[0]) continue;
                                h.h[0] -= damage;
                                if (h.c1 >= 0) h.c1 = n.locked ? 0 : std::min(3, h.c1 + 1);
                                n.locked = 0;
                                if (h.c2 >= 0) h.c2 = std::min(5, h.c2 + 1);
                                gain_exp(h, d.exp);
                                if (section == 20 && h.kills < 10 && ++h.kills == 10) {
                                    h.h[1] += 25;  // sword3 replaces sword2
                                    h.weapon = 3;
                                }
                            } else if (d.kind == 'd') {
                                if (h.h[4 + d.key] <= 0) continue;
                                --h.h[4 + d.key];
                            } else if (d.kind == 'p') {
                                h.h[0] += d.hp;
                                n.potion_hp += d.hp;
                                n.fresh = d.hp;
                            }
                            if (k == exit) {
                                ++exit_visits;
                                if (section == 20) h.h[4] = h.h[5] = 0;
                                if (section == 24) {
                                    h.achievement += h.h[4] > 0 ? 2 : 0;
                                    h.h[4] = 0;
                                    gain_exp(h, extra_exp);
                                }
                                if (section == 28 && h.c2 == 5) h.h[0] = heal(h.h[0]);
                                if (goal && (h.h[0] < goal_score || (goal_c1 >= 0 && h.c1 != goal_c1))) continue;
                                auto [it, fresh] = exits.try_emplace(h.signature(), h, 0);
                                if (fresh || h.h[0] > it->second.first.h[0]) it->second = {h, add_path(s.path, n.action)};
                                continue;
                            }
                            n.cleared |= bit(k);
                            n.reachable |= d.edges;
                            add_rooms(n, d.rooms);
                            if (goal) {
                                n.coarse |= projection[k];
                                if (!goal->can_beat(n)) { ++goal_pruned; continue; }
                            }
                            const Key key{n.cleared, !relax_power && !n.locked && n.hero.c1 >= 0 ? n.fresh : 0,
                                          (n.hero.c1 + 1) * 7 + n.hero.c2 + 1, n.locked};
                            auto [it, fresh] = labels.try_emplace(key, next.size());
                            if (fresh && next.size() >= cap) { cap_hit = true; break; }
                            if (fresh) next.push_back(n);
                            else if (h.h[0] > next[it->second].hero.h[0]) next[it->second] = n;
                        }
                        if (cap_hit) break;
                    }
                    if (cap_hit) break;
                }
                if (cap_hit) break;
            }
            peak = std::max(peak, next.size());
            if (width && next.size() > width) {
                truncated += next.size() - width;
                std::nth_element(next.begin(), next.begin() + width, next.end(), [this](auto& a, auto& b) {
                    return rank(a) > rank(b);
                });
                next.resize(width);
            }
            for (auto& n : next) n.path = add_path(n.path, n.action);
            if (depth % 5 == 0 || next.empty() || cap_hit) {
                std::cout << "depth=" << depth << " expanded=" << expanded << " next=" << next.size()
                          << " exits=" << exits.size() << '\n' << std::flush;
            }
            current.swap(next);
        }
        int best = 0;
        for (auto& [_, entry] : exits) {
            auto& [h, path] = entry;
            best = std::max(best, h.h[0]);
            for (auto v : h.h) out << v << ' ';
            out << h.exp << ' ' << h.level << ' ' << h.c1 << ' ' << h.c2 << ' ' << h.weapon << ' ' << h.kills << ' ' << h.achievement;
            std::vector<int> route;
            for (uint32_t p = path; p; p = paths[p].first) route.push_back(paths[p].second);
            for (auto i = route.rbegin(); i != route.rend(); ++i) out << ' ' << *i;
            out << '\n';
        }
        std::cout << "{\"expanded\":" << expanded << ",\"trials\":" << tries << ",\"truncated\":" << truncated
                  << ",\"peakLayer\":" << peak << ",\"stateCapHit\":" << (cap_hit ? "true" : "false")
                  << ",\"exitVisits\":" << exit_visits << ",\"exits\":" << exits.size() << ",\"bestHp\":" << best
                  << ",\"goalPruned\":" << goal_pruned << "}\n";
    }

    void set_goal(Search& coarse, int target, int c1) {
        if ((section != 24 && section != 28) || coarse.section != section || relax_power ||
            coarse.nodes.size() > 64 || coarse.potions || start.c1 < 0 ||
            (section == 28 && (start.c2 < 0 || c1 != -1)) ||
            (section == 24 && (start.c2 != -1 || c1 < 0 || c1 > 3)) ||
            coarse.start.h != start.h || coarse.start.signature() != start.signature())
            throw std::runtime_error("Goal table requires matching region entrances and a coarse graph");
        if (section == 24 && std::any_of(coarse.nodes.begin(), coarse.nodes.end(), [](const Node& d) {
                return is_battle(d) && d.exp;
            })) throw std::runtime_error("The fux24 goal table assumes fixed EXP before the exit");
        projection.resize(nodes.size());
        for (size_t k = 0; k < nodes.size(); ++k) {
            if (nodes[k].kind == 'p') continue;
            auto d = std::find_if(coarse.nodes.begin(), coarse.nodes.end(),
                                  [&](const Node& x) { return x.pos == nodes[k].pos; });
            if (d == coarse.nodes.end() || d->kind != nodes[k].kind)
                throw std::runtime_error("Exact graph does not match goal graph");
            projection[k] = UINT64_C(1) << (d - coarse.nodes.begin());
        }
        goal = &coarse;
        goal_score = target;
        goal_c1 = coarse.goal_c1 = c1;
        coarse.build_goal(target);
    }

private:
    static int cd(int c1, int c2) { return c1 * 6 + std::max(0, c2); }

    // The mask determines the connected rooms, additive stats, EXP and keys.
    // HP and cooldowns are the only remaining coordinates in the relaxed suffix.
    State coarse_state(uint64_t mask) const {
        State s;
        s.hero = start;
        Mask remaining = mask, rooms_seen = bit(root);
        int exp = 0;
        while (remaining) {
            const auto& d = nodes[pop(remaining)];
            s.reachable |= d.edges;
            rooms_seen |= d.rooms;
            if (d.kind == 'd') --s.hero.h[4 + d.key];
            if (is_battle(d)) exp += d.exp;
        }
        add_rooms(s, rooms_seen);
        gain_exp(s.hero, exp);
        s.cleared = mask;
        return s;
    }

    void build_goal(int score) {
        goal_layers.resize(nodes.size());
        goal_layers[0][0].high[cd(start.c1, start.c2)] = start.h[0] + rooms[root].gain[0];
        size_t masks = 0, feasible_masks = 0;
        int optimistic_best = 0;
        // Forward census: only materialize labels reachable from this entrance.
        // A heal may be spent at any mask, including before the next pickup.
        for (size_t layer = 0; layer < goal_layers.size(); ++layer) {
            for (auto& [mask, row] : goal_layers[layer]) {
                ++masks;
                const auto s = coarse_state(mask);
                row.potion_hp = s.potion_hp;
                for (int c1 = 0; section == 28 && c1 < 4; ++c1) {
                    const int h = row.high[cd(c1, 5)];
                    if (h) row.high[cd(c1, 0)] = std::max(row.high[cd(c1, 0)], heal(h));
                }
                goal_edges(s, [&](int k, bool skill, int from, int into, int gain) {
                    if (!row.high[from]) return;
                    const int hp = optimistic(s.hero, nodes[k], row.high[from], skill, into, gain, k == exit);
                    if (!hp) return;
                    if (k == exit) optimistic_best = std::max(optimistic_best, hp);
                    else {
                        auto& label = goal_layers.at(layer + 1)[mask | (UINT64_C(1) << k)].high[into];
                        label = std::max(label, hp);
                    }
                });
            }
        }
        // Invert only transitions that can reach the requested score. Relaxed
        // damage is nonincreasing in HP, and healing is nondecreasing in HP.
        for (size_t layer = goal_layers.size(); layer-- > 0;) {
            for (auto& [mask, row] : goal_layers[layer]) {
                const auto s = coarse_state(mask);
                goal_edges(s, [&](int k, bool skill, int from, int into, int gain) {
                    if (!row.high[from]) return;
                    int wanted = score;
                    if (k != exit) {
                        const auto& successor = goal_layers.at(layer + 1);
                        const auto it = successor.find(mask | (UINT64_C(1) << k));
                        if (it == successor.end()) return;
                        wanted = it->second.need[into];
                    }
                    int lo = 1, hi = std::min(row.high[from], row.need[from] - 1);
                    if (wanted == impossible || hi <= 0 ||
                        optimistic(s.hero, nodes[k], hi, skill, into, gain, k == exit) < wanted)
                        return;
                    while (lo < hi) {
                        const int mid = lo + (hi - lo) / 2;
                        if (optimistic(s.hero, nodes[k], mid, skill, into, gain, k == exit) >= wanted) hi = mid;
                        else lo = mid + 1;
                    }
                    row.need[from] = lo;
                });
                for (int c1 = 0; section == 28 && c1 < 4; ++c1) {
                    const int wanted = row.need[cd(c1, 0)];
                    const int index = cd(c1, 5);
                    int lo = 1, hi = std::min(row.high[index], row.need[index] - 1);
                    if (wanted == impossible || hi <= 0 || heal(hi) < wanted) continue;
                    while (lo < hi) {
                        const int mid = lo + (hi - lo) / 2;
                        if (heal(mid) >= wanted) hi = mid;
                        else lo = mid + 1;
                    }
                    row.need[index] = lo;
                }
                feasible_masks += std::any_of(row.need.begin(), row.need.end(), [](int x) { return x != impossible; });
            }
        }
        const auto need = goal_layers[0].at(0).need[cd(start.c1, start.c2)];
        std::cout << "{\"goal\":" << score << ",\"optimisticBest\":" << optimistic_best << ",\"goalMasks\":" << masks
                  << ",\"feasibleGoalMasks\":" << feasible_masks << ",\"rootNeed\":"
                  << (need == impossible ? -1 : need) << "}\n" << std::flush;
    }

    template<class F> void goal_edges(const State& s, F visit) const {
        Mask options = s.reachable & ~s.cleared;
        while (options) {
            const int k = pop(options);
            const auto& d = nodes[k];
            if (d.kind == 'd' && s.hero.h[4 + d.key] <= 0) continue;
            const bool battle = is_battle(d);
            int gain = 0;
            if (battle) {
                auto h = s.hero;
                h.h[0] = 0;
                gain_exp(h, d.exp);
                gain = h.h[0];
            } else if (k == exit && section == 24) {
                auto h = s.hero;
                h.h[0] = 0;
                gain_exp(h, extra_exp);
                gain = h.h[0];
            }
            Mask new_rooms = d.rooms & ~s.rooms;
            while (k != exit && new_rooms) gain += rooms[pop(new_rooms)].gain[0];
            for (int c1 = 0; c1 < 4; ++c1) {
                for (int c2 = 0; c2 < (section == 24 ? 1 : 6); ++c2) {
                    const int n1 = battle ? std::min(c1 + 1, 3) : c1;
                    const int n2 = battle && section == 28 ? std::min(c2 + 1, 5) : c2;
                    if (k != exit || goal_c1 < 0 || n1 == goal_c1)
                        visit(k, false, cd(c1, c2), cd(n1, n2), gain);
                    if (battle && c1 == 3) visit(k, true, cd(c1, c2), cd(0, n2), gain);
                }
            }
        }
    }

    static int optimistic(Hero h, const Node& d, int hp, bool skill, int into, int gain, bool exit) {
        h.h[0] = hp;
        const int damage = is_battle(d) ? d.damage(h, skill ? hp * 0.03 : 0, skill) : 0;
        if (damage < 0 || damage >= hp) return 0;
        const int after = hp - damage + gain;
        return exit && into % 6 == 5 ? heal(after) : after;
    }

    bool can_beat(const State& s) const {
        const auto& rows = goal_layers.at(std::popcount(s.coarse));
        const auto it = rows.find(s.coarse);
        if (it == rows.end()) throw std::runtime_error("An exact mask was absent from the relaxed graph");
        const auto& row = it->second;
        const auto index = cd(s.hero.c1, s.hero.c2);
        const int hp = s.hero.h[0] + row.potion_hp - s.potion_hp;
        if (row.potion_hp < s.potion_hp || hp > row.high[index])
            throw std::runtime_error("Goal projection was worse than the exact state");
        return hp >= row.need[index];
    }

    static int rank(const State& s) {
        const auto& h = s.hero;
        return h.h[0] + 100 * h.h[1] + 100 * h.h[2] + 9 * h.h[3] + 120 * h.h[4]
               + 180 * h.h[5] + h.exp + 50 * h.c1 + 180 * h.c2;
    }
    void gain_exp(Hero& h, int value) const {
        h.exp += value;
        while (h.level <= static_cast<int>(levels.size()) && h.exp >= levels[h.level - 1].need) {
            const auto& l = levels[h.level++ - 1];
            h.h[0] += l.hp;
            h.h[1] += l.atk;
            h.h[2] += l.def;
            if (l.skill == 500) h.c1 = 3;
            if (l.skill == 600) h.c2 = 5;
        }
    }
    void add_rooms(State& s, Mask m) const {
        m &= ~s.rooms;
        s.rooms |= m;
        while (m) {
            const auto& r = rooms[pop(m)];
            s.reachable |= r.edges;
            s.fresh += r.gain[0];
            s.potion_hp += r.gain[0];
            for (size_t i = 0; i < r.gain.size(); ++i) s.hero.h[i] += r.gain[i];
        }
    }
    uint32_t add_path(uint32_t old, int move) {
        paths.emplace_back(old, move);
        return static_cast<uint32_t>(paths.size() - 1);
    }
    int root{}, section{}, exit{}, extra_exp{};
    bool relax_power{}, carry_skill{};
    Mask potions{}, hp_rooms{};
    Hero start;
    std::vector<Room> rooms;
    std::vector<Node> nodes;
    std::vector<Level> levels;
    std::vector<int> order;
    Search* goal{};
    int goal_score{}, goal_c1{-1};
    size_t goal_pruned{};
    std::vector<uint64_t> projection;
    std::vector<GoalLayer> goal_layers;
    std::vector<std::pair<uint32_t, int>> paths{{0, -1}};
};

int main(int argc, char** argv) {
    if (argc < 5) {
        std::cerr << "Usage: skills.exe REGION.graph EXITS.txt WIDTH MAX_STATES [--relax-power|--carry-skill] [--order FILE] [--goal COARSE_GRAPH SCORE] [--goal-c1 COOLDOWN]\n";
        return 2;
    }
    try {
        std::ifstream graph(argv[1]);
        std::ofstream result(argv[2]);
        if (!graph || !result) throw std::runtime_error("Could not open graph or exits");
        bool relax = false, carry = false;
        std::ifstream guide;
        std::ifstream coarse;
        int goal_score = 0, goal_c1 = -1;
        for (int i = 5; i < argc; ++i) {
            std::string flag = argv[i];
            if (flag == "--relax-power") relax = true;
            else if (flag == "--carry-skill") carry = true;
            else if (flag == "--order" && i + 1 < argc && !guide.is_open()) {
                guide.open(argv[++i]);
                if (!guide) throw std::runtime_error("Could not open order");
            } else if (flag == "--goal" && i + 2 < argc && !coarse.is_open()) {
                coarse.open(argv[++i]);
                goal_score = std::stoi(argv[++i]);
                if (!coarse || goal_score <= 0) throw std::runtime_error("Invalid goal graph or score");
            } else if (flag == "--goal-c1" && i + 1 < argc && goal_c1 == -1) {
                goal_c1 = std::stoi(argv[++i]);
                if (goal_c1 < 0 || goal_c1 > 3) throw std::runtime_error("Invalid goal cooldown");
            } else throw std::runtime_error("Unexpected search option");
        }
        if (relax && carry) throw std::runtime_error("Free power cannot be combined with exact skill carry");
        if (goal_c1 >= 0 && !coarse.is_open()) throw std::runtime_error("--goal-c1 requires --goal");
        Search search(graph, relax, carry, guide.is_open() ? &guide : nullptr);
        const auto width = std::stoull(argv[3]), cap = std::stoull(argv[4]);
        if (coarse.is_open()) {
            Search upper(coarse, true, false, nullptr);
            search.set_goal(upper, goal_score, goal_c1);
            search.run(width, cap, result);
        } else search.run(width, cap, result);
        if (!result) throw std::runtime_error("Failed to write exits");
    } catch (const std::exception& e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
