import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { match } from "ts-pattern";

const readConstantRuleSetFn = (ruleSet: RuleSetSchema.Type | undefined): boolean | undefined => {
	if (ruleSet === undefined || ruleSet.rules.length === 0) return undefined;
	let constant = true;
	for (const rule of ruleSet.rules) {
		const value = match(rule)
			.with(
				{
					type: "constant",
				},
				({ value, not }) => value !== not,
			)
			.otherwise(() => undefined);
		if (value === false) return false;
		if (value === undefined) constant = false;
	}
	return constant ? true : undefined;
};

/** Only authored constant facts establish defaults; live requirements are never evaluated here. */
const readConstantConditionFn = (
	condition: ConditionSchema.Type,
	ruleSets: ReadonlyArray<RuleSetSchema.Type>,
): boolean | undefined => {
	if (condition.ruleSets.length === 0) return undefined;
	let constant = true;
	for (const reference of condition.ruleSets) {
		const value = readConstantRuleSetFn(
			ruleSets.find(({ uid }) => uid === reference.ruleSetUid),
		);
		if (value === undefined) constant = false;
		else if (value !== reference.not) return true;
	}
	return constant ? false : undefined;
};

/** Creates a Studio line draft with a caller-supplied immutable UID. */
export const createLineFn = (
	lines: ReadonlyArray<ProductionDraft.Line>,
	title: string,
	description: string,
	uid: string,
	catalog: Pick<GameConfig, "conditions" | "ruleSets">,
): ProductionDraft.Line => {
	const always =
		catalog.conditions.find(
			(condition) => readConstantConditionFn(condition, catalog.ruleSets) === true,
		)?.uid ?? "";
	const never =
		catalog.conditions.find(
			(condition) => readConstantConditionFn(condition, catalog.ruleSets) === false,
		)?.uid ?? "";
	return {
		uid,
		title,
		ui: "default",
		description,
		trigger: "manual",
		default: lines.length === 0,
		weight: 1,
		show: always,
		hide: never,
		enable: always,
		disable: never,
		runtimeMs: 30_000,
		input: [],
	};
};
