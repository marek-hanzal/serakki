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

it("keeps shadowed directional headers and receiver branch ownership distinct", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const headers = facts.operations.filter((operation) => operation.kind === "merge");
	expect(headers).toHaveLength(3);
	for (const header of headers) {
		expect(
			facts.edges.filter(
				({ operationId, kind }) => operationId === header.id && kind !== "merge-target",
			),
		).toEqual([]);
	}
	expect(
		facts.edges
			.filter(
				({ kind, operationId }) =>
					kind === "merge-target" && headers.some(({ id }) => id === operationId),
			)
			.map(({ to }) => to),
	).toEqual([
		"item:B",
		"item:B",
	]);
	const receiver = facts.operations.find(
		(operation) =>
			operation.kind === "line" &&
			operation.execution?.type === "merge" &&
			operation.execution.mergeOn === "received" &&
			operation.execution.mergeBranch === "target",
	);
	expect(receiver).toMatchObject({
		owner: "item:A",
		selfItemUids: [
			"A",
		],
	});
	expect(
		facts.edges
			.filter(
				({ operationId, kind }) =>
					operationId === receiver?.id && kind === "replace-outcome",
			)
			.map(({ to }) => to),
	).toEqual([
		"item:D",
	]);
});
