use std::collections::{BTreeMap, BTreeSet};

use mota_core::{evaluate_route, h5_normal_damage, ActionId, FightActionIr, RouteLabIr, TowerIr};
use serde::Serialize;

#[derive(Clone, Debug)]
pub struct SolveRequest {
    pub tower: TowerIr,
    pub time_limit_ms: Option<u64>,
    pub memory_limit_mb: Option<u64>,
}

#[derive(Clone, Debug, Default)]
pub struct ConversionAssignmentSolver;

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConversionSolveReport {
    pub solver: String,
    pub tower_id: String,
    pub difficulty: String,
    pub feasible: bool,
    pub final_hp: i64,
    pub total_damage: i64,
    pub route: Vec<u32>,
    pub route_names: Vec<String>,
    pub explored_states: u64,
    pub notes: Vec<String>,
}

impl ConversionAssignmentSolver {
    pub fn solve_ir(&self, ir: &RouteLabIr) -> ConversionSolveReport {
        let validation = validate_conversion_ir(ir);
        if let Err(message) = validation {
            return infeasible_report(ir, vec![message]);
        }

        let goal = ir.actions.iter().find(|action| action.is_goal).unwrap();
        let non_goal_actions: Vec<&FightActionIr> =
            ir.actions.iter().filter(|action| !action.is_goal).collect();
        let cost_matrix = build_cost_matrix(ir, &non_goal_actions);
        let Some(assignment) = min_cost_assignment(&cost_matrix) else {
            return infeasible_report(
                ir,
                vec!["no finite assignment found for conversion tower".to_string()],
            );
        };

        let mut ordered: Vec<(usize, u32)> = non_goal_actions
            .iter()
            .enumerate()
            .map(|(row, action)| (assignment[row], action.id))
            .collect();
        ordered.sort_by_key(|(slot, action_id)| (*slot, *action_id));

        let mut route: Vec<u32> = ordered.into_iter().map(|(_, action_id)| action_id).collect();
        route.push(goal.id);

        let evaluation = evaluate_route(ir, &route);
        let route_names = route_names(ir, &route);
        let mut notes = vec![
            "conversion assignment solver".to_string(),
            format!("non_goal_actions={}", non_goal_actions.len()),
        ];
        if let Some(failure) = evaluation.failure.clone() {
            notes.push(failure);
        }

        ConversionSolveReport {
            solver: "conversion-assignment".to_string(),
            tower_id: ir.tower_id.clone(),
            difficulty: ir.difficulty.clone(),
            feasible: evaluation.feasible,
            final_hp: evaluation.final_stats.hp,
            total_damage: evaluation.total_damage,
            route,
            route_names,
            explored_states: cost_matrix.len().saturating_mul(cost_matrix.len()) as u64,
            notes,
        }
    }
}

fn validate_conversion_ir(ir: &RouteLabIr) -> Result<(), String> {
    if ir.schema_version != 1 {
        return Err(format!("unsupported schemaVersion {}", ir.schema_version));
    }
    let goals = ir.actions.iter().filter(|action| action.is_goal).count();
    if goals != 1 {
        return Err(format!("expected exactly one goal action, found {goals}"));
    }
    for action in ir.actions.iter().filter(|action| !action.is_goal) {
        if action.conversion_delta.atk != 1 || action.conversion_delta.def != 0 {
            return Err(format!(
                "non-goal action {} has unsupported conversion delta atk={} def={}",
                action.id, action.conversion_delta.atk, action.conversion_delta.def
            ));
        }
    }
    Ok(())
}

fn build_cost_matrix(ir: &RouteLabIr, actions: &[&FightActionIr]) -> Vec<Vec<i64>> {
    actions
        .iter()
        .map(|action| {
            (0..actions.len())
                .map(|slot| {
                    let mut stats = ir.initial_stats.clone();
                    stats.atk += slot as i64;
                    h5_normal_damage(&stats, *action).unwrap_or(INFINITE_COST)
                })
                .collect()
        })
        .collect()
}

const INFINITE_COST: i64 = 1_000_000_000_000;

fn min_cost_assignment(cost: &[Vec<i64>]) -> Option<Vec<usize>> {
    let n = cost.len();
    if n == 0 {
        return Some(Vec::new());
    }
    if cost.iter().any(|row| row.len() != n) {
        return None;
    }

    let mut u = vec![0_i64; n + 1];
    let mut v = vec![0_i64; n + 1];
    let mut p = vec![0_usize; n + 1];
    let mut way = vec![0_usize; n + 1];

    for i in 1..=n {
        p[0] = i;
        let mut j0 = 0;
        let mut minv = vec![INFINITE_COST; n + 1];
        let mut used = vec![false; n + 1];

        loop {
            used[j0] = true;
            let i0 = p[j0];
            let mut delta = INFINITE_COST;
            let mut j1 = 0;
            for j in 1..=n {
                if used[j] {
                    continue;
                }
                let cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
                if cur < minv[j] {
                    minv[j] = cur;
                    way[j] = j0;
                }
                if minv[j] < delta {
                    delta = minv[j];
                    j1 = j;
                }
            }
            if delta >= INFINITE_COST {
                return None;
            }
            for j in 0..=n {
                if used[j] {
                    u[p[j]] += delta;
                    v[j] -= delta;
                } else {
                    minv[j] -= delta;
                }
            }
            j0 = j1;
            if p[j0] == 0 {
                break;
            }
        }

        loop {
            let j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
            if j0 == 0 {
                break;
            }
        }
    }

    let mut assignment = vec![usize::MAX; n];
    for j in 1..=n {
        if p[j] != 0 {
            assignment[p[j] - 1] = j - 1;
        }
    }
    if assignment.iter().any(|slot| *slot == usize::MAX) {
        return None;
    }
    Some(assignment)
}

fn route_names(ir: &RouteLabIr, route: &[u32]) -> Vec<String> {
    let by_id: BTreeMap<u32, &FightActionIr> =
        ir.actions.iter().map(|action| (action.id, action)).collect();
    route
        .iter()
        .map(|action_id| {
            by_id
                .get(action_id)
                .map(|action| action.display_name.clone())
                .unwrap_or_else(|| format!("#{action_id}"))
        })
        .collect()
}

fn infeasible_report(ir: &RouteLabIr, notes: Vec<String>) -> ConversionSolveReport {
    ConversionSolveReport {
        solver: "conversion-assignment".to_string(),
        tower_id: ir.tower_id.clone(),
        difficulty: ir.difficulty.clone(),
        feasible: false,
        final_hp: ir.initial_stats.hp,
        total_damage: 0,
        route: vec![],
        route_names: vec![],
        explored_states: 0,
        notes,
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SolveReport {
    pub route: Vec<ActionId>,
    pub score_hp: i64,
    pub explored_states: u64,
    pub notes: Vec<String>,
}

pub trait Solver {
    fn name(&self) -> &'static str;
    fn solve(&self, request: &SolveRequest) -> SolveReport;
}

#[derive(Clone, Debug, Default)]
pub struct BaselineSolver;

impl Solver for BaselineSolver {
    fn name(&self) -> &'static str {
        "baseline"
    }

    fn solve(&self, request: &SolveRequest) -> SolveReport {
        let route = request.tower.actions.iter().map(|action| action.id).collect();
        SolveReport {
            route,
            score_hp: request.tower.initial_state.stats.hp,
            explored_states: request.tower.actions.len() as u64,
            notes: vec!["placeholder: preserves input action order".to_string()],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PrecedenceEdge {
    pub before: ActionId,
    pub after: ActionId,
    pub support: usize,
}

#[derive(Clone, Debug, Default)]
pub struct RouteFusionInput {
    pub routes: Vec<Vec<ActionId>>,
}

impl RouteFusionInput {
    pub fn majority_precedence_edges(&self, minimum_support: usize) -> Vec<PrecedenceEdge> {
        let mut support: BTreeMap<(ActionId, ActionId), usize> = BTreeMap::new();

        for route in &self.routes {
            let positions: BTreeMap<ActionId, usize> = route
                .iter()
                .enumerate()
                .map(|(index, action_id)| (*action_id, index))
                .collect();
            let ids: BTreeSet<ActionId> = positions.keys().copied().collect();

            for before in &ids {
                for after in &ids {
                    if before == after {
                        continue;
                    }
                    if positions[before] < positions[after] {
                        *support.entry((*before, *after)).or_insert(0) += 1;
                    }
                }
            }
        }

        support
            .into_iter()
            .filter_map(|((before, after), count)| {
                if count >= minimum_support {
                    Some(PrecedenceEdge {
                        before,
                        after,
                        support: count,
                    })
                } else {
                    None
                }
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use mota_core::{
        ConversionDeltaIr, FightActionIr, MonsterStatsIr, ObjectiveIr, RouteLabIr, StatBlockIr,
    };

    #[test]
    fn route_fusion_extracts_supported_order() {
        let input = RouteFusionInput {
            routes: vec![vec![1, 2, 3], vec![1, 3, 2], vec![4, 1, 2]],
        };

        let edges = input.majority_precedence_edges(2);
        assert!(edges.iter().any(|edge| edge.before == 1 && edge.after == 2));
        assert!(edges.iter().any(|edge| edge.before == 1 && edge.after == 3));
    }

    #[test]
    fn hungarian_assignment_is_stable_for_equal_costs() {
        let cost = vec![vec![1, 1], vec![1, 1]];
        let first = min_cost_assignment(&cost);
        let second = min_cost_assignment(&cost);
        assert_eq!(first, second);
        assert!(matches!(first, Some(ref assignment) if assignment.len() == 2));
    }

    #[test]
    fn conversion_solver_appends_goal_last() {
        let ir = RouteLabIr {
            schema_version: 1,
            tower_id: "tiny".to_string(),
            difficulty: "Easy".to_string(),
            initial_stats: StatBlockIr {
                hp: 1000,
                atk: 10,
                def: 0,
                mdef: 0,
                money: 0,
                exp: 0,
                level: 1,
            },
            objective: ObjectiveIr {
                kind: "reachGoalAfterAllFights".to_string(),
                goal_action_ids: vec![3],
            },
            actions: vec![
                fight(1, "a", 10, 1, 0, 1, false),
                fight(2, "b", 10, 1, 0, 1, false),
                fight(3, "goal", 1, 0, 11, 0, true),
            ],
            unsupported_events: vec![],
        };

        let report = ConversionAssignmentSolver.solve_ir(&ir);
        assert!(report.feasible);
        assert_eq!(report.route.last(), Some(&3));
    }

    fn fight(
        id: u32,
        name: &str,
        hp: i64,
        atk: i64,
        def: i64,
        atk_delta: i64,
        is_goal: bool,
    ) -> FightActionIr {
        FightActionIr {
            id,
            source_id: format!("MT:{id}"),
            floor_id: "MT".to_string(),
            x: id as i32,
            y: 0,
            tile: id as i32,
            enemy_id: name.to_string(),
            display_name: name.to_string(),
            monster_stats: MonsterStatsIr {
                hp,
                atk,
                def,
                money: 0,
                exp: 0,
            },
            conversion_delta: ConversionDeltaIr {
                atk: atk_delta,
                def: 0,
            },
            is_goal,
        }
    }
}
