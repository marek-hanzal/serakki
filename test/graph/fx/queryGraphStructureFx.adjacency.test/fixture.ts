import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { projectFn } from "../createProjectGraphFx.test/fixtures";

export const facts = compileGraphFactsFn(
	projectFn([
		[
			"A",
			"B",
		],
		[
			"A",
			"B",
		],
		[
			"A",
			"C",
		],
		[
			"A",
			"T",
		],
		[
			"B",
			"D",
		],
		[
			"B",
			"T",
		],
		[
			"C",
			"D",
		],
		[
			"D",
			"B",
		],
		[
			"D",
			"T",
		],
	]).config,
);
export const nodes = new Map(
	facts.nodes.map((node) => [
		node.id,
		node,
	]),
);

// Authored owner and interaction-array position name each parallel edge independently.
export const interactionOccurrences = new Map(
	facts.edges
		.filter((edge) => edge.kind === "interaction-selector")
		.map((edge) => [
			edge.id,
			`${edge.source[1]}:${edge.source[3]}`,
		]),
);

// The public traversal boundary receives data rows, independently of path exploration.
export const adjacency: ReadonlyMap<
	string,
	readonly (readonly [
		number,
		string,
	])[]
> = new Map(
	facts.nodes.map((node) => [
		node.id,
		facts.edges
			.flatMap((edge, index) =>
				edge.from === node.id
					? [
							[
								index,
								edge.to,
							] as const,
						]
					: [],
			)
			.reverse(),
	]),
);
