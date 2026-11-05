import { match, P } from "ts-pattern";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";

type Node = ConditionSchema.Node;
type Group = Extract<
	Node,
	{
		type: "group";
	}
>;

type Edit =
	| {
			readonly type: "append";
			readonly rule: RuleSchema.Type;
			readonly uid: string;
	  }
	| {
			readonly type: "replace";
			readonly node: Node;
	  }
	| {
			readonly type: "duplicate";
			readonly node: Node;
			readonly uid: string;
	  }
	| {
			readonly type: "remove";
			readonly uid: string;
	  }
	| {
			readonly type: "move";
			readonly direction: -1 | 1;
	  }
	| {
			readonly type: "indent";
			readonly uid: string;
			readonly rootUid: string;
	  }
	| {
			readonly type: "outdent";
			readonly uid: string;
			readonly node: Node;
	  };

const groupFn = (uid: string, children: Node[], operator: Group["operator"] = "and"): Group => ({
	type: "group",
	uid,
	title: "",
	operator,
	not: false,
	children,
});

const editAtFn = (group: Group, path: readonly number[], edit: Edit): Group => {
	const [index, next, ...rest] = path;
	const node = group.children[index];
	if (node === undefined) return group;
	const replaceFn = (...nodes: Node[]): Group => ({
		...group,
		children: [
			...group.children.slice(0, index),
			...nodes,
			...group.children.slice(index + 1),
		],
	});
	if (next !== undefined) {
		if (node.type !== "group") return group;
		if (edit.type !== "outdent" || rest.length !== 0) {
			const updated = editAtFn(
				node,
				[
					next,
					...rest,
				],
				edit,
			);
			return updated.children.length === 0 ? replaceFn() : replaceFn(updated);
		}

		const lifted = node.children[next];
		if (lifted === undefined) return group;
		// Keep the authored order when lifting a row from the middle of a group.
		const before = node.children.slice(0, next);
		const after = node.children.slice(next + 1);
		return replaceFn(
			...(before.length === 0
				? []
				: [
						{
							...node,
							children: before,
						},
					]),
			edit.node,
			...(after.length === 0
				? []
				: [
						{
							...node,
							uid: before.length === 0 ? node.uid : edit.uid,
							children: after,
						},
					]),
		);
	}
	return match(edit)
		.with(
			{
				type: P.union("append", "outdent"),
			},
			() => group,
		)
		.with(
			{
				type: "replace",
			},
			({ node }) => replaceFn(node),
		)
		.with(
			{
				type: "duplicate",
			},
			({ node: copy }) => replaceFn(node, copy),
		)
		.with(
			{
				type: "remove",
			},
			() => replaceFn(),
		)
		.with(
			{
				type: "move",
			},
			({ direction }) => {
				const sibling = group.children[index + direction];
				if (sibling === undefined) return group;
				const children = [
					...group.children,
				];
				children[index] = sibling;
				children[index + direction] = node;
				return {
					...group,
					children,
				};
			},
		)
		.with(
			{
				type: "indent",
			},
			({ uid }) => {
				const previous = group.children[index - 1];
				const next = group.children[index + 1];
				const children = [
					...group.children,
				];
				if (previous?.type === "group") {
					children.splice(index - 1, 2, {
						...previous,
						children: [
							...previous.children,
							node,
						],
					});
					return {
						...group,
						children,
					};
				}
				if (next?.type === "group") {
					children.splice(index, 2, {
						...next,
						children: [
							node,
							...next.children,
						],
					});
					return {
						...group,
						children,
					};
				}
				return replaceFn(
					groupFn(
						uid,
						[
							node,
						],
						group.operator,
					),
				);
			},
		)
		.exhaustive();
};

/** Edit one owned occurrence. Paths address child indices; the empty path addresses the root. */
export const editConditionTreeFn = (root: Node, path: readonly number[], edit: Edit): Node => {
	if (edit.type === "append") {
		if (root.type === "group") {
			if (root.children.length === 0) return edit.rule;
			return {
				...root,
				children: [
					...root.children,
					edit.rule,
				],
			};
		}
		return groupFn(edit.uid, [
			root,
			edit.rule,
		]);
	}
	if (path.length > 0) {
		if (root.type !== "group") return root;
		return editAtFn(root, path, edit);
	}
	return match(edit)
		.with(
			{
				type: "replace",
			},
			({ node }) => node,
		)
		.with(
			{
				type: "duplicate",
			},
			({ node, uid }) =>
				groupFn(uid, [
					root,
					node,
				]),
		)
		.with(
			{
				type: "remove",
			},
			({ uid }) => groupFn(uid, []),
		)
		.with(
			{
				type: "indent",
			},
			({ uid, rootUid }) =>
				groupFn(rootUid, [
					groupFn(uid, [
						root,
					]),
				]),
		)
		.otherwise(() => root);
};
