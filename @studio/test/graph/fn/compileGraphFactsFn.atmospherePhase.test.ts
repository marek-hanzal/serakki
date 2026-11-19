import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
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
				101: itemFn(101, {
					title: "A",
					conditions: [
						{
							uid: 2007,
							title: "Weather",
							root: {
								type: "atmosphere-phase",
								space: {
									type: "space",
									spaceUid: 201,
								},
								atmosphereUid: 701,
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
						uid: 701,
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
			ownerItemUid: 101,
			uid: 2007,
		});
		const source = [
			"items",
			101,
			"conditions",
			0,
			"root",
		];
		expect(facts.edges.filter((edge) => edge.from === from)).toEqual([
			expect.objectContaining({
				to: "atmosphere:701",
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
				to: "space:201",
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
