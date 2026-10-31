import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { adversarialConfigFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves independent item roles in a compiler-valid cyclic authored world", async () => {
	const config = adversarialConfigFn();
	const diagnostics = await Effect.runPromise(
		validateGameConfigFx({
			config,
			provenance: {
				items: {},
			},
		}),
	);
	expect(diagnostics.filter((diagnostic) => diagnostic.severity === "error")).toEqual([]);
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const inputs = facts.edges.filter((edge) => edge.kind === "line-material");
	expect(
		inputs.map(({ from, to, kind, source }) => [
			from,
			to,
			kind,
			source.slice(4),
		]),
	).toEqual(
		expect.arrayContaining([
			[
				"item:B",
				"item:A",
				"line-material",
				[
					"input",
					0,
					"query",
					"selector",
					"itemUid",
				],
			],
			[
				"item:B",
				"item:A",
				"line-material",
				[
					"input",
					1,
					"query",
					"selector",
					"itemUid",
				],
			],
			[
				"item:C",
				"item:B",
				"line-material",
				[
					"input",
					0,
					"query",
					"selector",
					"itemUid",
				],
			],
			[
				"item:A",
				"item:C",
				"line-material",
				[
					"input",
					0,
					"query",
					"selector",
					"itemUid",
				],
			],
		]),
	);
	expect(inputs).toHaveLength(4);
	expect(
		inputs
			.filter((edge) => edge.kind === "line-material" && edge.to === "item:A")
			.map((edge) => edge.annotations.input),
	).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				mode: "consume",
				quantity: {
					min: 1,
					max: 3,
				},
			}),
			expect.objectContaining({
				mode: "reserve",
				quantity: {
					min: 1,
					max: 1,
				},
			}),
		]),
	);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:A",
				to: "item:B",
				kind: "line-item-outcome",
			}),
		]),
	);
});

it("keeps shadowed directional merges and receiver transport ownership distinct", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const merges = facts.edges.filter((edge) => edge.kind.startsWith("merge-"));
	expect(
		merges.map(({ from, to, kind, source, annotations }) => [
			from,
			to,
			kind,
			source[3],
			annotations.role,
		]),
	).toEqual(
		expect.arrayContaining([
			[
				"item:A",
				"item:B",
				"merge-target",
				0,
				"target",
			],
			[
				"item:A",
				"item:B",
				"merge-target",
				1,
				"target",
			],
			[
				"item:A",
				"item:D",
				"merge-replacement",
				1,
				"target",
			],
			[
				"item:B",
				"item:D",
				"merge-target-replacement",
				1,
				"target",
			],
			[
				"item:A",
				"space:T",
				"merge-space",
				2,
				"receiver",
			],
			[
				"item:A",
				"item:D",
				"merge-replacement",
				2,
				"receiver",
			],
		]),
	);
	expect(merges.filter((edge) => edge.kind === "merge-target" && edge.source[3] === 2)).toEqual(
		[],
	);
	expect(
		merges
			.filter((edge) => edge.kind === "merge-item-outcome")
			.map((edge) => [
				edge.from,
				edge.to,
				edge.source[3],
			]),
	).toEqual([
		[
			"item:A",
			"item:B",
			0,
		],
		[
			"item:A",
			"item:B",
			2,
		],
	]);
});
