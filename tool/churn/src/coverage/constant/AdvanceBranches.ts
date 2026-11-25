const retired = "!serakki::item::handle::live(items, owner)";

/** The Tick samples Job gates and rechecks due Item identities at two different boundaries. */
export const AdvanceBranches = {
	source: "@engine/src/simulation/fn/advance.cpp",
	snapshot: "simulation-advance.cpp",
	branches: {
		loop: {
			anchor: "step < steps",
		},
		runnable: {
			anchor: "serakki::condition::evaluate(run_while, context, outcomes.condition).active",
		},
		ready: {
			anchor: "serakki::job::credit(session, job_slot)",
		},
		heldOwner: {
			anchor: "items.holds[owner.slot] != 0",
		},
		retiredOwner: {
			anchor: `if (${retired}) {\n                    continue;`,
			expression: retired,
		},
		retiredBeforePulse: {
			anchor: `if (${retired}) {\n                        break;`,
			expression: retired,
		},
	},
} as const;
