use std::collections::BTreeMap;

pub type ActionId = u32;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct StatBlock {
    pub hp: i64,
    pub atk: i64,
    pub def: i64,
    pub mdef: i64,
    pub money: i64,
    pub exp: i64,
    pub level: i64,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ResourceState {
    pub stats: StatBlock,
    pub yellow_keys: i64,
    pub blue_keys: i64,
    pub red_keys: i64,
    pub flags: BTreeMap<String, i64>,
}

impl ResourceState {
    pub fn can_pay_keys(&self, yellow: i64, blue: i64, red: i64) -> bool {
        self.yellow_keys >= yellow && self.blue_keys >= blue && self.red_keys >= red
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Monster {
    pub id: String,
    pub stats: StatBlock,
    pub money: i64,
    pub exp: i64,
    pub special: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ActionKind {
    Fight { monster_id: String },
    PickItem { item_id: String },
    OpenDoor { yellow: i64, blue: i64, red: i64 },
    Shop { shop_id: String, choice_id: String },
    TriggerEvent { event_id: String },
    MoveFloor { floor_id: String },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Action {
    pub id: ActionId,
    pub label: String,
    pub kind: ActionKind,
    pub requires: Vec<ActionId>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct TowerIr {
    pub tower_id: String,
    pub initial_state: ResourceState,
    pub actions: Vec<Action>,
    pub monsters: BTreeMap<String, Monster>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GameState {
    pub resources: ResourceState,
    pub completed_actions: Vec<ActionId>,
}

impl GameState {
    pub fn new(resources: ResourceState) -> Self {
        Self {
            resources,
            completed_actions: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EvalResult {
    pub feasible: bool,
    pub final_state: GameState,
    pub failure: Option<String>,
}

#[derive(Clone, Debug, Default)]
pub struct DamageModel;

impl DamageModel {
    pub fn normal_monster_damage(hero: &StatBlock, monster: &StatBlock) -> Option<i64> {
        let hero_damage = (hero.atk - monster.def).max(0);
        if hero_damage == 0 {
            return None;
        }

        let rounds = (monster.hp + hero_damage - 1) / hero_damage;
        let monster_damage = (monster.atk - hero.def).max(0);
        Some((rounds - 1).max(0) * monster_damage)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normal_damage_is_zero_when_monster_cannot_hurt() {
        let hero = StatBlock {
            hp: 100,
            atk: 20,
            def: 20,
            ..StatBlock::default()
        };
        let monster = StatBlock {
            hp: 30,
            atk: 15,
            def: 5,
            ..StatBlock::default()
        };

        assert_eq!(DamageModel::normal_monster_damage(&hero, &monster), Some(0));
    }

    #[test]
    fn invincible_monster_returns_none() {
        let hero = StatBlock {
            atk: 10,
            ..StatBlock::default()
        };
        let monster = StatBlock {
            hp: 30,
            def: 10,
            ..StatBlock::default()
        };

        assert_eq!(DamageModel::normal_monster_damage(&hero, &monster), None);
    }
}

