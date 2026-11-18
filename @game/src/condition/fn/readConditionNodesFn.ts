import type { ConditionSchema } from "~/condition/schema/ConditionSchema";

export namespace readConditionNodesFn {
	export interface Entry {
		readonly node: ConditionSchema.Node;
		readonly path: readonly (string | number)[];
		readonly parent?: ConditionSchema.Group;
		readonly index: number;
	}
}

/** Authored depth-first order and exact paths for schema, diagnostics and relationship reads. */
export const readConditionNodesFn = (root: ConditionSchema.Node): readConditionNodesFn.Entry[] => {
	const pending: readConditionNodesFn.Entry[] = [
		{
			node: root,
			path: [
				"root",
			],
			index: 0,
		},
	];
	const entries: readConditionNodesFn.Entry[] = [];
	let entry = pending.pop();
	while (entry !== undefined) {
		entries.push(entry);
		const { node, path } = entry;
		if (node.type === "group") {
			for (let index = node.children.length - 1; index >= 0; index--) {
				const child = node.children[index];
				pending.push({
					node: child,
					parent: node,
					index,
					path: [
						...path,
						"children",
						index,
					],
				});
			}
		}
		entry = pending.pop();
	}
	return entries;
};
