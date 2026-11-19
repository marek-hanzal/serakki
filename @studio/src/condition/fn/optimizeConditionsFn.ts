import type { z } from "zod";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";

const optimizeRootFn = (root: ConditionSchema.Node): ConditionSchema.Node => {
	if (root.type !== "group") return root;
	const replaced = new Map<ConditionSchema.Node, ConditionSchema.Node>();
	for (const { node } of readConditionNodesFn(root).reverse()) {
		if (node.type !== "group") continue;
		const children = node.children.map((child) => replaced.get(child) ?? child);
		if (children.length === 1) {
			const [child] = children;
			replaced.set(
				node,
				node.not
					? {
							...child,
							not: !child.not,
						}
					: child,
			);
		} else if (children.some((child, index) => child !== node.children[index])) {
			replaced.set(node, {
				...node,
				children,
			});
		}
	}
	return replaced.get(root) ?? root;
};

/** A singleton group only contributes its NOT. Keep the Condition UID and Rule hint. */
export const optimizeConditionsFn = (
	conditions: z.infer<typeof ConditionSchema>[],
): z.infer<typeof ConditionSchema>[] => {
	const optimized = conditions.map((condition) => {
		const root = optimizeRootFn(condition.root);
		return root === condition.root
			? condition
			: {
					...condition,
					root,
				};
	});
	return optimized.every((condition, index) => condition === conditions[index])
		? conditions
		: optimized;
};
