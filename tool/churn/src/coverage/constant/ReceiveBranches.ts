/** Follows Move contact through Receive selection and revalidation of the incoming participant. */
export const ReceiveBranches = {
	contact: {
		source: "@engine/src/contact/fn/apply.cpp",
		snapshot: "contact-apply.cpp",
		branches: {
			applyOwner: {
				anchor: "rule.on == Direction::apply",
			},
			missingSubject: {
				anchor: "live_subject == kNoSlot",
			},
		},
	},
	move: {
		source: "@engine/src/move/fn/execute.cpp",
		snapshot: "move-execute.cpp",
		branches: {
			refused: {
				anchor: "if (!status)",
				expression: "!status",
			},
		},
	},
} as const;
