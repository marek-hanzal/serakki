use std::collections::{HashMap, HashSet};

use crate::board_geometry::BoardGeometry;
use crate::item_location::Position;

#[derive(Clone, Debug)]
pub struct MoveTarget {
    pub item_id: String,
    pub position: Position,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MoveStep {
    pub position: Position,
    pub contact_item_id: Option<String>,
}

pub enum MoveGoal<'a> {
    Wander { contacts: &'a [MoveTarget] },
    Nearest { targets: &'a [MoveTarget] },
}

#[derive(Debug, PartialEq, Eq)]
pub enum MovePlan {
    Wander {
        steps: Vec<MoveStep>,
        visited_cells: usize,
    },
    Target {
        step: MoveStep,
        target_item_id: String,
        distance: u64,
        visited_cells: usize,
    },
    Blocked {
        visited_cells: usize,
    },
}

fn key(position: &Position) -> (u64, u64) {
    (position.x, position.y)
}

fn neighbors(
    position: &Position,
    geometry: &BoardGeometry,
    disabled: &HashSet<(u64, u64)>,
    claimed: &HashSet<(u64, u64)>,
) -> Vec<Position> {
    let cell = |position: &Position| {
        position.x < geometry.width
            && position.y < geometry.height
            && !disabled.contains(&key(position))
    };
    let free = |position: &Position| cell(position) && !claimed.contains(&key(position));
    let mut neighbors = Vec::new();
    for dy in -1..=1_i64 {
        for dx in -1..=1_i64 {
            if dx == 0 && dy == 0 {
                continue;
            }
            let (Some(x), Some(y)) = (
                position.x.checked_add_signed(dx),
                position.y.checked_add_signed(dy),
            ) else {
                continue;
            };
            let next = Position { x, y };
            if !cell(&next) {
                continue;
            }
            if dx != 0
                && dy != 0
                && (!free(&Position { x, y: position.y }) || !free(&Position { x: position.x, y }))
            {
                continue;
            }
            neighbors.push(next);
        }
    }
    neighbors
}

/// One equal-cost diagonal BFS. Row-major endpoints and adjacency settle every shortest-route tie.
pub fn read_move_path(
    geometry: &BoardGeometry,
    origin: &Position,
    claims: &[Position],
    goal: MoveGoal<'_>,
) -> MovePlan {
    let claimed: HashSet<_> = claims.iter().map(key).collect();
    let disabled: HashSet<_> = geometry.mask.iter().map(key).collect();
    if !geometry.is_cell(origin) {
        return MovePlan::Blocked { visited_cells: 0 };
    }
    let targets = match &goal {
        MoveGoal::Wander { contacts } => *contacts,
        MoveGoal::Nearest { targets } => *targets,
    };
    let mut endpoints = HashMap::new();
    for target in targets {
        if geometry.is_cell(&target.position) && target.position != *origin {
            endpoints.insert(key(&target.position), target.item_id.clone());
        }
    }
    if matches!(goal, MoveGoal::Wander { .. }) {
        let steps = neighbors(origin, geometry, &disabled, &claimed)
            .into_iter()
            .filter_map(|position| {
                let contact_item_id = endpoints.get(&key(&position)).cloned();
                (!claimed.contains(&key(&position)) || contact_item_id.is_some()).then_some(
                    MoveStep {
                        position,
                        contact_item_id,
                    },
                )
            })
            .collect();
        return MovePlan::Wander {
            steps,
            visited_cells: 1,
        };
    }
    if endpoints.is_empty() {
        return MovePlan::Blocked { visited_cells: 0 };
    }
    let mut queue = vec![origin.clone()];
    let mut seen = HashSet::from([key(origin)]);
    let mut first_steps: HashMap<(u64, u64), Position> = HashMap::new();
    let mut cursor = 0;
    let mut distance = 0;
    let mut visited_cells = 0;
    while cursor < queue.len() {
        let end = queue.len();
        let mut selected: Option<(Position, Position, String)> = None;
        while cursor < end {
            let current = &queue[cursor];
            let next_cells = neighbors(current, geometry, &disabled, &claimed);
            let inherited = first_steps.get(&key(current)).cloned();
            cursor += 1;
            visited_cells += 1;
            for next in next_cells {
                if seen.contains(&key(&next)) {
                    continue;
                }
                let first = inherited.clone().unwrap_or_else(|| next.clone());
                if let Some(item_id) = endpoints.get(&key(&next)) {
                    if selected
                        .as_ref()
                        .is_none_or(|(position, _, _)| (next.y, next.x) < (position.y, position.x))
                    {
                        selected = Some((next, first, item_id.clone()));
                    }
                    continue;
                }
                if claimed.contains(&key(&next)) {
                    continue;
                }
                seen.insert(key(&next));
                first_steps.insert(key(&next), first);
                queue.push(next);
            }
        }
        distance += 1;
        if let Some((_, position, target_item_id)) = selected {
            return MovePlan::Target {
                step: MoveStep {
                    position,
                    contact_item_id: (distance == 1).then(|| target_item_id.clone()),
                },
                target_item_id,
                distance,
                visited_cells,
            };
        }
    }
    MovePlan::Blocked { visited_cells }
}
