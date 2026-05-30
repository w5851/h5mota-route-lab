use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RouteLabIr {
    pub schema_version: u32,
    pub tower_id: String,
    pub difficulty: String,
    pub initial_stats: StatBlockIr,
    pub objective: ObjectiveIr,
    pub actions: Vec<FightActionIr>,
    #[serde(default)]
    pub unsupported_events: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StatBlockIr {
    pub hp: i64,
    pub atk: i64,
    pub def: i64,
    pub mdef: i64,
    pub money: i64,
    pub exp: i64,
    pub level: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ObjectiveIr {
    pub kind: String,
    #[serde(default)]
    pub goal_action_ids: Vec<u32>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FightActionIr {
    pub id: u32,
    pub source_id: String,
    pub floor_id: String,
    pub x: i32,
    pub y: i32,
    pub tile: i32,
    pub enemy_id: String,
    pub display_name: String,
    pub monster_stats: MonsterStatsIr,
    pub conversion_delta: ConversionDeltaIr,
    pub is_goal: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MonsterStatsIr {
    pub hp: i64,
    pub atk: i64,
    pub def: i64,
    pub money: i64,
    pub exp: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConversionDeltaIr {
    pub atk: i64,
    pub def: i64,
}

