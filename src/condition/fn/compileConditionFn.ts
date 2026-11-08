import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { HasCounterRuleSchema } from "~/counter/schema/HasCounterRuleSchema";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { match, P } from "ts-pattern";

export namespace compileConditionFn {
	export interface RuleStep {
		readonly type: "rule";
		readonly rule: RuleSchema.Type;
		readonly ruleSetUid?: IdSchema.Type;
		readonly ruleIndex: number;
		readonly inverted: boolean;
	}

	export interface GroupStep {
		readonly type: "group";
		readonly uid: IdSchema.Type;
		readonly operator: "and" | "or";
		end: number;
		lastHint: number;
	}

	export type Step = RuleStep | GroupStep;

	export type Admission =
		| {
				readonly type: "origin";
				readonly ruleSetUid?: IdSchema.Type;
				readonly ruleIndex: number;
		  }
		| {
				readonly type: "counter";
				readonly ruleSetUid?: IdSchema.Type;
				readonly ruleIndex: number;
				readonly rule: CounterRuleSchema.Type | HasCounterRuleSchema.Type;
		  }
		| {
				readonly type: "item-error";
				readonly itemUid: IdSchema.Type;
		  }
		| {
				readonly type: "condition-error";
				readonly issue: Pick<
					ConditionEvaluationError,
					"ruleSetUid" | "ruleIndex" | "spaceUid" | "atmosphereUid" | "phaseUid" | "group"
				> & {
					readonly reason:
						| "empty-ruleset"
						| "missing-space"
						| "missing-atmosphere"
						| "missing-atmosphere-phase"
						| "missing-group";
				};
		  };

	export interface Plan {
		readonly steps: readonly Step[];
		readonly admission: readonly Admission[];
	}
}

/** Preorder tape. De Morgan propagates NOT without copying or reordering any primitive. */
const compileStepsFn = (root: ConditionSchema.Node): compileConditionFn.Step[] => {
	type Pending =
		| {
				readonly kind: "visit";
				readonly node: ConditionSchema.Node;
				readonly inverted: boolean;
				readonly groupUid?: string;
				readonly index: number;
		  }
		| {
				readonly kind: "close";
				readonly close: compileConditionFn.GroupStep;
				readonly start: number;
		  };
	const pending: Pending[] = [
		{
			kind: "visit",
			node: root,
			inverted: false,
			index: 0,
		},
	];
	const steps: compileConditionFn.Step[] = [];
	let lastHint = -1;
	let entry = pending.pop();
	while (entry !== undefined) {
		if (entry.kind === "close") {
			entry.close.end = steps.length;
			entry.close.lastHint = lastHint > entry.start ? lastHint : -1;
		} else {
			const { node, inverted, groupUid, index } = entry;
			if (node.type === "group") {
				const negated = inverted !== (node.not ?? false);
				const step: compileConditionFn.GroupStep = {
					type: "group",
					uid: node.uid,
					operator: (node.operator === "and") !== negated ? "and" : "or",
					end: 0,
					lastHint: -1,
				};
				pending.push({
					kind: "close",
					close: step,
					start: steps.length,
				});
				steps.push(step);
				for (let i = node.children.length - 1; i >= 0; i--)
					pending.push({
						kind: "visit",
						node: node.children[i],
						inverted: negated,
						groupUid: node.uid,
						index: i,
					});
			} else {
				if (node.hint !== undefined) lastHint = steps.length;
				steps.push({
					type: "rule",
					rule: node,
					ruleSetUid: groupUid,
					ruleIndex: index,
					inverted: inverted !== (node.not ?? false),
				});
			}
		}
		entry = pending.pop();
	}
	return steps;
};

type DefinitionFailure = Extract<
	compileConditionFn.Admission,
	{
		type: "item-error" | "condition-error";
	}
>;

const readSelectorFailureFn = (
	selector: SelectorSchema.Type,
	config: GameConfig,
): DefinitionFailure | undefined =>
	match(selector)
		.with(
			{
				type: "any",
			},
			() => undefined,
		)
		.with(
			{
				type: "item",
			},
			({ itemUid }) =>
				config.itemById.get(itemUid) === undefined
					? ({
							type: "item-error",
							itemUid,
						} satisfies DefinitionFailure)
					: undefined,
		)
		.with(
			{
				type: "group",
			},
			({ group }) => {
				for (const item of config.itemById.values())
					if (item.groups?.includes(group)) return undefined;
				return {
					type: "condition-error",
					issue: {
						reason: "missing-group",
						group,
					},
				} satisfies DefinitionFailure;
			},
		)
		.exhaustive();

const readRuleAdmissionFn = (
	rule: RuleSchema.Type,
	config: GameConfig,
): {
	readonly spatial: boolean;
	readonly failure?: DefinitionFailure;
} =>
	match(rule)
		.with(
			{
				type: P.union("counter", "has-counter", "time"),
			},
			() => ({
				spatial: false,
			}),
		)
		.with(
			{
				type: "range",
			},
			({ query }) => ({
				spatial: true,
				failure: readSelectorFailureFn(query.selector, config),
			}),
		)
		.with(
			{
				type: "pattern",
			},
			({ cells }) => {
				for (const { expect } of cells) {
					const failure = match(expect)
						.with(P.union("empty", "occupied"), () => undefined)
						.otherwise((selector) => readSelectorFailureFn(selector, config));
					if (failure !== undefined)
						return {
							spatial: true,
							failure,
						};
				}
				return {
					spatial: true,
				};
			},
		)
		.with(
			{
				type: "illumination",
			},
			() => ({
				spatial: true,
			}),
		)
		.with(
			{
				type: "in-space",
			},
			({ spaceUid }) => ({
				spatial: true,
				failure: config.spaces.some(({ uid }) => uid === spaceUid)
					? undefined
					: ({
							type: "condition-error",
							issue: {
								reason: "missing-space",
								spaceUid,
							},
						} satisfies DefinitionFailure),
			}),
		)
		.with(
			{
				type: "atmosphere-phase",
			},
			({ space, atmosphereUid, phaseUid }) => {
				const { spatial, spaceUid } = match(space)
					.with(
						{
							type: "origin",
						},
						() => ({
							spatial: true,
							spaceUid: undefined,
						}),
					)
					.with(
						{
							type: "space",
						},
						({ spaceUid }) => ({
							spatial: false,
							spaceUid,
						}),
					)
					.exhaustive();
				const atmosphere = config.atmospheres.find(({ uid }) => uid === atmosphereUid);
				let reason:
					| "missing-space"
					| "missing-atmosphere"
					| "missing-atmosphere-phase"
					| undefined;
				if (spaceUid !== undefined && !config.spaces.some(({ uid }) => uid === spaceUid))
					reason = "missing-space";
				else if (atmosphere === undefined) reason = "missing-atmosphere";
				else if (
					phaseUid !== undefined &&
					!atmosphere.lighting.phases.some(({ uid }) => uid === phaseUid)
				)
					reason = "missing-atmosphere-phase";
				return {
					spatial,
					failure:
						reason === undefined
							? undefined
							: ({
									type: "condition-error",
									issue: {
										reason,
										spaceUid,
										atmosphereUid,
										phaseUid,
									},
								} satisfies DefinitionFailure),
				};
			},
		)
		.exhaustive();

/** Static failures stay ordered data: earlier live context admission must still win. */
export const compileConditionFn = ({
	root,
	config,
}: {
	readonly root: ConditionSchema.Node;
	readonly config: GameConfig;
}): compileConditionFn.Plan => {
	const steps = compileStepsFn(root);
	const admission: compileConditionFn.Admission[] = [];
	let originPrepared = false;
	for (const [index, step] of steps.entries()) {
		if (step.type === "group") {
			if (step.end === index + 1) {
				admission.push({
					type: "condition-error",
					issue: {
						reason: "empty-ruleset",
						ruleSetUid: step.uid,
					},
				});
				break;
			}
			continue;
		}
		const { rule, ruleSetUid, ruleIndex } = step;
		const { spatial, failure } = readRuleAdmissionFn(rule, config);
		if (failure !== undefined) {
			admission.push(
				failure.type === "item-error"
					? failure
					: {
							type: "condition-error",
							issue: {
								ruleSetUid,
								ruleIndex,
								...failure.issue,
							},
						},
			);
			break;
		}
		if (spatial && !originPrepared) {
			admission.push({
				type: "origin",
				ruleSetUid,
				ruleIndex,
			});
			originPrepared = true;
		}
		if (rule.type === "counter" || rule.type === "has-counter")
			admission.push({
				type: "counter",
				ruleSetUid,
				ruleIndex,
				rule,
			});
	}
	return {
		steps,
		admission,
	};
};
