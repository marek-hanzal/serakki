import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { validatePreparedGameConfigFx } from "~/game-config-validation/fx/validatePreparedGameConfigFx";
import { prepareGameSourceProvenanceFn } from "~/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { adversarialConfigFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves independent item roles in a compiler-valid cyclic authored world", async () => {
	const config = adversarialConfigFn();
	const diagnostics = await Effect.runPromise(
		validatePreparedGameConfigFx({
			config: prepareGameConfigFn(config),
			provenance: prepareGameSourceProvenanceFn({
				items: {},
			}),
		}).pipe(Effect.provide(TestEngineImageLayer)),
	);
	expect(diagnostics.filter((diagnostic) => diagnostic.severity === "error")).toEqual([]);
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const inputs = facts.edges.filter((edge) => edge.kind === "line-material");
	expect(
		inputs.map(({ from, to, kind, source }) => [
			from,
			to,
			kind,
			source.slice(5),
		]),
	).toEqual(
		expect.arrayContaining([
			[
				"item:102",
				"item:101",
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
				"item:102",
				"item:101",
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
				"item:103",
				"item:102",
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
				"item:101",
				"item:103",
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
			.filter((edge) => edge.kind === "line-material" && edge.to === "item:101")
			.map((edge) => edge.annotations.input),
	).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				quantity: 1,
			}),
			expect.objectContaining({
				quantity: 1,
			}),
		]),
	);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:101",
				to: "item:102",
				kind: "line-item-outcome",
			}),
		]),
	);
});

it("keeps shadowed directional headers and receiver branch ownership distinct", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const headers = facts.operations.filter((operation) => operation.kind === "interaction");
	expect(headers).toHaveLength(3);
	for (const header of headers) {
		expect(
			facts.edges.filter(
				({ operationId, kind }) =>
					operationId === header.id && kind !== "interaction-selector",
			),
		).toEqual([]);
	}
	expect(
		facts.edges
			.filter(
				({ kind, operationId }) =>
					kind === "interaction-selector" && headers.some(({ id }) => id === operationId),
			)
			.map(({ from, to, annotations }) => `${annotations.role}:${from}->${to}`)
			.sort(),
	).toEqual([
		"source:item:101->item:101",
		"source:item:102->item:101",
		"source:item:103->item:101",
		"source:item:104->item:101",
		"target:item:101->item:102",
		"target:item:101->item:102",
	]);
	const receiver = facts.operations.find(
		(operation) =>
			operation.kind === "interaction-branch" &&
			operation.interaction.on === "receive" &&
			operation.branch === "receiver",
	);
	expect(receiver).toMatchObject({
		owner: "item:101",
		selfItemUids: [
			101,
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
		"item:104",
	]);
});
