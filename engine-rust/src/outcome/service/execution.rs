use std::cell::Cell;
use std::collections::HashSet;
use std::rc::Rc;

/// One outer Outcome invocation owns the allowance. Causal children share that allowance
/// but retain separate visited paths; rejected inner candidates cannot replenish work.
#[derive(Clone, Debug)]
pub struct OutcomeExecution {
    remaining: Rc<Cell<u16>>,
    pub visited_interactions: HashSet<String>,
    pub interaction_seed: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BudgetAdmission {
    Admitted,
    Exhausted,
}

#[derive(Clone, Debug)]
pub enum InteractionVisit {
    Entered(OutcomeExecution),
    Reentry { key: String },
}

impl Default for OutcomeExecution {
    fn default() -> Self {
        Self::new()
    }
}

impl OutcomeExecution {
    pub fn new() -> Self {
        Self {
            remaining: Rc::new(Cell::new(128)),
            visited_interactions: HashSet::new(),
            interaction_seed: None,
        }
    }

    pub fn admit(&self) -> BudgetAdmission {
        let remaining = self.remaining.get();
        if remaining == 0 {
            return BudgetAdmission::Exhausted;
        }
        self.remaining.set(remaining - 1);
        BudgetAdmission::Admitted
    }

    pub fn with_visit(&self, key: String) -> InteractionVisit {
        let mut child = self.clone();
        if !child.visited_interactions.insert(key.clone()) {
            return InteractionVisit::Reentry { key };
        }
        InteractionVisit::Entered(child)
    }

    pub fn with_interaction_seed(&self, seed: String) -> Self {
        let mut child = self.clone();
        child.interaction_seed = Some(seed);
        child
    }
}
