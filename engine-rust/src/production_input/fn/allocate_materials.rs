use std::collections::{HashMap, HashSet, VecDeque};

pub struct MaterialSlot {
    pub candidates: Vec<u64>,
    pub quantity: u64,
}

/// Stable narrow-first matching with alternating paths; one identity pays at most one slot.
pub fn allocate_materials(slots: &[MaterialSlot]) -> Vec<Vec<u64>> {
    let mut selected: Vec<HashSet<u64>> = slots.iter().map(|_| HashSet::new()).collect();
    let mut next = vec![0; slots.len()];
    let mut owner_by_id: HashMap<u64, usize> = HashMap::new();
    let mut order: Vec<_> = (0..slots.len()).collect();
    order.sort_by_key(|index| slots[*index].candidates.len());
    for start in order {
        // Work is bounded by the concrete candidate cohort, even when the authored request
        // exceeds the host index range. Exhausted search returns an ordinary partial plan.
        while u64::try_from(selected[start].len()).expect("Allocated identity counts fit u64")
            < slots[start].quantity
        {
            let mut found = false;
            while next[start] < slots[start].candidates.len() {
                let id = &slots[start].candidates[next[start]];
                next[start] += 1;
                if owner_by_id.contains_key(id) {
                    continue;
                }
                selected[start].insert(*id);
                owner_by_id.insert(*id, start);
                found = true;
                break;
            }
            if found {
                continue;
            }
            let mut pending = VecDeque::from([start]);
            let mut visited = HashSet::from([start]);
            let mut paths: HashMap<usize, (usize, u64)> = HashMap::new();
            'search: while let Some(slot) = pending.pop_front() {
                for id in &slots[slot].candidates {
                    let Some(owner) = owner_by_id.get(id).copied() else {
                        let mut destination = slot;
                        let mut available = *id;
                        loop {
                            selected[destination].insert(available);
                            owner_by_id.insert(available, destination);
                            let Some((previous, claimed)) = paths.get(&destination) else {
                                break;
                            };
                            selected[destination].remove(claimed);
                            available = *claimed;
                            destination = *previous;
                        }
                        found = true;
                        break 'search;
                    };
                    if visited.insert(owner) {
                        paths.insert(owner, (slot, *id));
                        pending.push_back(owner);
                    }
                }
            }
            if !found {
                break;
            }
        }
    }
    slots
        .iter()
        .enumerate()
        .map(|(index, slot)| {
            slot.candidates
                .iter()
                .filter(|id| selected[index].contains(*id))
                .cloned()
                .collect()
        })
        .collect()
}
