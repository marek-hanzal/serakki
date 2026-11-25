const linear = "(now >= range.from.milliseconds && now < range.until.milliseconds)";
const wrapped = "(now >= range.from.milliseconds || now < range.until.milliseconds)";
const from = "now >= range.from.milliseconds";
const until = "now < range.until.milliseconds";
const explanation = "(!explain || instruction_at(group.rejected_witness).has_hint ||";

/** Each entry identifies one native comparison by its source span and containing expression. */
export const ConditionBranches = {
	source: "@engine/src/condition/fn/evaluate.cpp",
	snapshot: "evaluate.cpp",
	branches: {
		hasCounterCase: {
			anchor: "case Operation::has_counter",
		},
		hasCounterSnapshot: {
			anchor: "same_snapshot ? has_counter() : with_mark(self_mark, has_counter)",
			expression: "same_snapshot",
		},
		counterRange: {
			valueSnapshot: {
				anchor: "same_snapshot ? read_counter() : with_mark(self_mark, read_counter)",
				expression: "same_snapshot",
			},
			minimum: {
				present: {
					anchor: "if (range.minimum &&",
					expression: "range.minimum",
				},
				inclusive: {
					anchor: "range.minimum_inclusive",
				},
				rejected: {
					anchor:
						"(range.minimum_inclusive ? units < range.minimum->units : units <= range.minimum->units)",
				},
			},
			maximum: {
				present: {
					anchor: "if (range.maximum &&",
					expression: "range.maximum",
				},
				inclusive: {
					anchor: "range.maximum_inclusive",
				},
				rejected: {
					anchor:
						"(range.maximum_inclusive ? units > range.maximum->units : units >= range.maximum->units)",
				},
			},
		},
		prerequisites: {
			snapshot: {
				anchor: "same_snapshot ? check_prerequisites() : with_mark(self_mark, check_prerequisites)",
				expression: "same_snapshot",
			},
			withoutExplanation: {
				anchor: "if (!explain && program.prerequisites_fit_mask)",
				expression: "!explain",
			},
			fitsMask: {
				anchor: "program.prerequisites_fit_mask",
			},
			maskMatches: {
				anchor:
					"(items.counter_masks[self_slot] & program.prerequisite_mask) == program.prerequisite_mask",
			},
			hasCounter: {
				anchor: "serakki::counter::has(items, self_slot, prerequisite.counter.index)",
			},
			firstMissing: {
				anchor: "missing_instruction == kNoInstruction",
			},
			missingWithoutExplanation: {
				anchor: "if (!explain || instruction_at(prerequisite.instruction).has_hint)",
				expression: "!explain",
			},
			missingHasHint: {
				anchor: "instruction_at(prerequisite.instruction).has_hint",
			},
			missing: {
				anchor: "missing != kNoInstruction",
			},
		},
		timeBounds: {
			anchor: "range.from.milliseconds <= range.until.milliseconds",
		},
		linearFrom: {
			anchor: linear,
			expression: from,
		},
		linearUntil: {
			anchor: linear,
			expression: until,
		},
		wrappedFrom: {
			anchor: wrapped,
			expression: from,
		},
		wrappedUntil: {
			anchor: wrapped,
			expression: until,
		},
		populationReach: {
			anchor: "range.query.reach == Reach::world",
		},
		populationSnapshot: {
			anchor:
				"same_snapshot ? read_population() : with_mark(context.population_mark, read_population)",
			expression: "same_snapshot",
		},
		populationMinimum: {
			anchor: "count >= *range.minimum",
		},
		populationMaximum: {
			anchor: "count <= *range.maximum",
		},
		spaceDefinition: {
			anchor: "spaces.rows[space_slot].active_def == rule.space.index",
		},
		spaceSnapshot: {
			anchor: "same_snapshot ? matches_space() : with_mark(context.context_mark, matches_space)",
			expression: "same_snapshot",
		},
		patternSnapshot: {
			anchor:
				"return same_snapshot ? matches_pattern() : with_mark(context.population_mark, matches_pattern);",
			expression: "same_snapshot",
		},
		logic: {
			isAnd: {
				anchor: "is_and ? (group.rejected_witness != kNoInstruction &&",
				expression: "is_and",
			},
			undecided: {
				anchor: "if (!decided && cursor < head.end)",
				expression: "!decided",
			},
			nextChild: {
				anchor: "if (!decided && cursor < head.end)",
				expression: "cursor < head.end",
			},
			orRejected: {
				anchor: "if (is_and || !active)",
				expression: "!active",
			},
			withoutExplanation: {
				anchor: explanation,
				expression: "!explain",
			},
			blockingHint: {
				anchor: explanation,
				expression: "instruction_at(group.rejected_witness).has_hint",
			},
			noLastHint: {
				anchor: "head.last_hint == kNoInstruction",
			},
			pastLastHint: {
				anchor: "cursor > head.last_hint",
			},
		},
		atmosphere: {
			snapshot: {
				anchor:
					"return same_snapshot ? matches_phase() : with_mark(context.context_mark, matches_phase);",
				expression: "same_snapshot",
			},
			namedSpace: {
				anchor: "rule.named_space.uid != 0",
			},
			missingSpace: {
				anchor: [
					"if (space_slot == kNoSlot) {",
					"                            return false;",
					"                        }",
					"                        if (serakki::atmosphere::effective",
				].join("\n"),
				expression: "space_slot == kNoSlot",
			},
			differentAtmosphere: {
				anchor: [
					"serakki::atmosphere::effective(spaces.rows[space_slot], config).uid !=",
					"                            rule.atmosphere.uid",
				].join("\n"),
			},
			noPhase: {
				anchor: "rule.phase.uid == 0",
			},
			phase: {
				anchor: [
					"serakki::atmosphere::phase(",
					"                                                          config.atmospheres.entries[rule.atmosphere.index],",
					"                                                          population_clock",
					"                                                      ) == rule.phase.index",
				].join("\n"),
			},
		},
	},
} as const;
