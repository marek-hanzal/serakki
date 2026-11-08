import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { configFn, itemFn } from "./compileGraphFactsFn.test/fixtures";

it("keeps the authored phase and explicit global Space references separate from operations", () => {
	const phase = DefaultAtmosphereLighting.phases[0];
	if (phase === undefined) throw new Error("Missing default Atmosphere phase");
	for (const phaseUid of [
		undefined,
		phase.uid,
	]) {
		const config = configFn(
			{
				A: itemFn("A", {
					conditions: [
						{
							uid: "condition:weather",
							title: "Weather",
							root: {
								type: "atmosphere-phase",
								space: {
									type: "space",
									spaceUid: "T",
								},
								atmosphereUid: "atmosphere:default",
								phaseUid,
								not: true,
							},
						},
					],
				}),
			},
			{
				atmospheres: [
					{
						uid: "atmosphere:default",
						title: "Default",
						lighting: {
							shadowCapacity: 1,
							phases: [
								phase,
							],
						},
					},
				],
			},
		);
		const facts = compileGraphFactsFn(prepareGameConfigFn(config));
		const from = readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: "A",
			uid: "condition:weather",
		});
		const source = [
			"items",
			"A",
			"conditions",
			0,
			"root",
		];
		expect(facts.edges.filter((edge) => edge.from === from)).toEqual([
			expect.objectContaining({
				to: "atmosphere:atmosphere:default",
				kind: "rule-atmosphere-phase",
				source: [
					...source,
					phaseUid === undefined ? "atmosphereUid" : "phaseUid",
				],
				annotations: {
					not: true,
					ruleIndex: 0,
					phaseUid,
				},
				operationId: undefined,
			}),
			expect.objectContaining({
				to: "space:T",
				kind: "rule-space",
				source: [
					...source,
					"space",
					"spaceUid",
				],
				annotations: {
					not: true,
					ruleIndex: 0,
				},
				operationId: undefined,
			}),
		]);
		expect(compileGraphOperationIndexFn(facts).operations).toHaveLength(0);
	}
});
