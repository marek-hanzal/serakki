import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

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
}

/** Preorder tape. De Morgan propagates NOT without copying or reordering any primitive. */
export const compileConditionFn = (root: ConditionSchema.Group): compileConditionFn.Step[] => {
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
