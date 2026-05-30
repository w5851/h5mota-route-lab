use std::collections::{BTreeMap, BTreeSet};

use crate::ir::{FightActionIr, RouteLabIr, StatBlockIr};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RouteEvaluation {
    pub feasible: bool,
    pub final_stats: StatBlockIr,
    pub total_damage: i64,
    pub failure: Option<String>,
}

pub fn evaluate_route(ir: &RouteLabIr, route: &[u32]) -> RouteEvaluation {
    let action_by_id: BTreeMap<u32, &FightActionIr> =
        ir.actions.iter().map(|action| (action.id, action)).collect();
    let mut seen = BTreeSet::new();
    let mut stats = ir.initial_stats.clone();
    let mut total_damage = 0;
    let mut goal_seen = false;

    if route.len() != ir.actions.len() {
        return infeasible(
            stats,
            total_damage,
            format!(
                "route length {} does not match action count {}",
                route.len(),
                ir.actions.len()
            ),
        );
    }

    for (index, action_id) in route.iter().enumerate() {
        if !seen.insert(*action_id) {
            return infeasible(stats, total_damage, format!("duplicate action id {action_id}"));
        }
        let Some(action) = action_by_id.get(action_id).copied() else {
            return infeasible(stats, total_damage, format!("unknown action id {action_id}"));
        };

        if goal_seen {
            return infeasible(
                stats,
                total_damage,
                format!("action {action_id} appears after goal action"),
            );
        }
        if action.is_goal && index + 1 != route.len() {
            return infeasible(
                stats,
                total_damage,
                format!("goal action {action_id} is not last"),
            );
        }

        let current_atk = stats.atk;
        let Some(damage) = h5_normal_damage(&stats, action) else {
            return infeasible(
                stats,
                total_damage,
                format!(
                    "action {} ({}) is not breakable at atk {}",
                    action.id, action.display_name, current_atk
                ),
            );
        };

        stats.hp -= damage;
        total_damage += damage;
        if stats.hp <= 0 {
            return infeasible(
                stats,
                total_damage,
                format!("hero died at action {} ({})", action.id, action.display_name),
            );
        }

        stats.money += action.monster_stats.money;
        stats.exp += action.monster_stats.exp;
        stats.atk = (stats.atk + action.conversion_delta.atk).max(0);
        stats.def = (stats.def + action.conversion_delta.def).max(0);

        if action.is_goal {
            goal_seen = true;
        }
    }

    if !goal_seen {
        return infeasible(stats, total_damage, "route does not contain a goal action".to_string());
    }
    if seen.len() != action_by_id.len() {
        return infeasible(stats, total_damage, "route is missing actions".to_string());
    }

    RouteEvaluation {
        feasible: true,
        final_stats: stats,
        total_damage,
        failure: None,
    }
}

pub fn h5_normal_damage(hero: &StatBlockIr, action: &FightActionIr) -> Option<i64> {
    let hero_per_damage = hero.atk - action.monster_stats.def;
    if hero_per_damage <= 0 {
        return None;
    }
    let turns = ceil_div(action.monster_stats.hp, hero_per_damage);
    let per_damage = (action.monster_stats.atk - hero.def).max(0);
    let damage = ((turns - 1).max(0) * per_damage - hero.mdef).max(0);
    Some(damage)
}

fn ceil_div(value: i64, divisor: i64) -> i64 {
    (value + divisor - 1) / divisor
}

fn infeasible(stats: StatBlockIr, total_damage: i64, failure: String) -> RouteEvaluation {
    RouteEvaluation {
        feasible: false,
        final_stats: stats,
        total_damage,
        failure: Some(failure),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ir::{ConversionDeltaIr, FightActionIr, MonsterStatsIr, ObjectiveIr, RouteLabIr};

    #[test]
    fn h5_damage_uses_ceil_turns_minus_one() {
        let hero = stats(1000, 100);
        let action = fight(1, "a", 11845, 41, 17, 1, false);
        assert_eq!(h5_normal_damage(&hero, &action), Some(5822));
    }

    #[test]
    fn evaluator_rejects_duplicate_actions() {
        let ir = tiny_ir();
        let result = evaluate_route(&ir, &[1, 1]);
        assert!(!result.feasible);
        assert!(result.failure.unwrap().contains("duplicate"));
    }

    #[test]
    fn evaluator_rejects_missing_actions() {
        let ir = tiny_ir();
        let result = evaluate_route(&ir, &[2]);
        assert!(!result.feasible);
        assert!(result.failure.unwrap().contains("route length"));
    }

    #[test]
    fn evaluator_rejects_unbreakable_action() {
        let mut ir = tiny_ir();
        ir.actions[0].monster_stats.def = 100;
        let result = evaluate_route(&ir, &[1, 2]);
        assert!(!result.feasible);
        assert!(result.failure.unwrap().contains("not breakable"));
    }

    fn tiny_ir() -> RouteLabIr {
        RouteLabIr {
            schema_version: 1,
            tower_id: "tiny".to_string(),
            difficulty: "Easy".to_string(),
            initial_stats: stats(1000, 10),
            objective: ObjectiveIr {
                kind: "reachGoalAfterAllFights".to_string(),
                goal_action_ids: vec![2],
            },
            actions: vec![
                fight(1, "a", 10, 1, 0, 1, false),
                fight(2, "goal", 1, 0, 10, 0, true),
            ],
            unsupported_events: vec![],
        }
    }

    fn stats(hp: i64, atk: i64) -> StatBlockIr {
        StatBlockIr {
            hp,
            atk,
            def: 0,
            mdef: 0,
            money: 0,
            exp: 0,
            level: 1,
        }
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
