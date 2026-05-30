use std::{env, error::Error, fs, io};

use mota_core::{Action, ActionKind, ResourceState, RouteLabIr, StatBlock, TowerIr};
use mota_solvers::{BaselineSolver, ConversionAssignmentSolver, SolveRequest, Solver};

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<String> = env::args().collect();
    if args.get(1).map(String::as_str) == Some("solve") {
        let ir_path = parse_solve_ir_path(&args)?;
        let content = fs::read_to_string(ir_path)?;
        let ir: RouteLabIr = serde_json::from_str(&content)?;
        let report = ConversionAssignmentSolver.solve_ir(&ir);
        println!("{}", serde_json::to_string_pretty(&report)?);
        return Ok(());
    }

    if args.iter().any(|arg| arg == "--smoke") {
        run_smoke();
        return Ok(());
    }

    println!("h5mota-route-lab");
    println!("Try: cargo run -- --smoke");
    println!("Try: cargo run -- solve --ir <ir.json>");
    Ok(())
}

fn parse_solve_ir_path(args: &[String]) -> Result<&str, Box<dyn Error>> {
    let mut index = 2;
    while index < args.len() {
        if args[index] == "--ir" {
            return args
                .get(index + 1)
                .map(String::as_str)
                .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "missing value for --ir").into());
        }
        index += 1;
    }
    Err(io::Error::new(io::ErrorKind::InvalidInput, "solve requires --ir <path>").into())
}

fn run_smoke() {
    let tower = TowerIr {
        tower_id: "smoke".to_string(),
        initial_state: ResourceState {
            stats: StatBlock {
                hp: 1000,
                atk: 10,
                def: 10,
                ..StatBlock::default()
            },
            yellow_keys: 1,
            ..ResourceState::default()
        },
        actions: vec![
            Action {
                id: 1,
                label: "pick yellow gem".to_string(),
                kind: ActionKind::PickItem {
                    item_id: "yellowGem".to_string(),
                },
                requires: vec![],
            },
            Action {
                id: 2,
                label: "open yellow door".to_string(),
                kind: ActionKind::OpenDoor {
                    yellow: 1,
                    blue: 0,
                    red: 0,
                },
                requires: vec![1],
            },
        ],
        monsters: Default::default(),
    };
    let solver = BaselineSolver;
    let report = solver.solve(&SolveRequest {
        tower,
        time_limit_ms: Some(1000),
        memory_limit_mb: Some(256),
    });

    println!("solver={}", solver.name());
    println!("route={:?}", report.route);
    println!("explored_states={}", report.explored_states);
}
