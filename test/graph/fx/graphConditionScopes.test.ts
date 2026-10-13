import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("publishes global rule scope through discovery and flow evidence while inputs stay Board-local", async () => {
	const config = configFn({
		owner: itemFn("owner", {
			lines: [
				lineFn("produce", {
					input: [
						{
							type: "materials",
							query: queryFn("marker", "any"),
							quantity: {
								min: 1,
							},
							mode: "consume",
						},
					],
					rules: [
						{
							type: "enable",
							when: [
								{
									type: "exists",
									query: queryFn("marker", "spaces"),
								},
							],
						},
						{
							type: "show",
							when: [
								{
									type: "exists",
									query: queryFn("marker", "any"),
								},
							],
						},
					],
					outcome: outputFn("result"),
				}),
			],
		}),
		marker: itemFn("marker"),
		result: itemFn("result"),
	});
	const graph = await Effect.runPromise(createProjectGraphFx());
	const published = await Effect.runPromise(
		graph.publishFx({
			...projectFn([]),
			config: prepareGameConfigFn(config),
		}),
	);
	const discovery = await Effect.runPromise(
		published.discoveryFx({
			kind: "connections",
			from: "item:owner",
			to: "item:marker",
		}),
	);
	expect(
		discovery.edges.map(({ kind, metadata }) => ({
			kind,
			distance: metadata.distance,
			boardLocal: metadata.boardLocal,
		})),
	).toEqual([
		{
			kind: "line-material",
			distance: "any",
			boardLocal: true,
		},
		{
			kind: "rule-reference",
			distance: "spaces",
			boardLocal: false,
		},
		{
			kind: "rule-reference",
			distance: "any",
			boardLocal: true,
		},
	]);
	const flow = await Effect.runPromise(
		published.discoveryFx({
			kind: "flow",
			from: "item:owner",
			to: "item:result",
		}),
	);
	expect(flow.flows?.[0]?.steps[0]?.evidence.facts).toContain(
		"Operation rule 1: enable when ALL (marker [item:marker]; distance=spaces; quantity > 0)",
	);
});
