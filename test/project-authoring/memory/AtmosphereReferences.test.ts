import { Effect } from "effect";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { readAtmosphereRuleReferencesFn } from "~/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("protects the exact phase, Atmosphere and named Space referenced by Item Rules", async () => {
	for (const phaseUid of [
		undefined,
		DefaultAtmosphereLighting.phases[0]!.uid,
	]) {
		const config = structuredClone(studioTestPayload.config);
		const phase = DefaultAtmosphereLighting.phases[0];
		if (phase === undefined) throw new Error("Missing default Atmosphere phase");
		// The same local phase UID in a different Atmosphere cannot satisfy this reference.
		const lighting = {
			shadowCapacity: 1,
			phases: [
				phase,
			],
		};
		config.atmospheres.push(
			{
				uid: "calendar",
				title: "Calendar",
				lighting,
			},
			{
				uid: "other",
				title: "Other",
				lighting,
			},
		);
		const condition = {
			uid: "condition:calendar",
			title: "Calendar",
			root: {
				type: "group",
				operator: "and",
				uid: "group:calendar",
				title: "Calendar group",
				children: [
					{
						type: "atmosphere-phase",
						space: {
							type: "space",
							spaceUid: "remote",
						},
						atmosphereUid: "calendar",
						phaseUid,
						not: false,
					},
				],
			},
		} satisfies ConditionSchema.Type;
		const conditions = config.items.water.conditions;
		const conditionIndex = conditions.length;
		conditions.push(condition);
		const repository = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				projects: [],
			}),
		);
		const created = await Effect.runPromise(
			repository.createProjectFx({
				...studioTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
				config: GameConfigSchema.parse(config),
			}),
		);
		expect(readAtmosphereRuleReferencesFn(created.config, "calendar")).toMatchObject([
			{
				ownerKind: "item",
				conditionUid: condition.uid,
				ruleSetUid: "group:calendar",
				phaseUid,
			},
		]);
		const saved = serializeGameConfigFn(created.config);
		const rulePath = [
			"items",
			"water",
			"conditions",
			conditionIndex,
			"root",
			"children",
			0,
		];
		const candidates = [
			{
				field: [
					"phaseUid",
				],
				config: {
					...saved,
					atmospheres: saved.atmospheres.map((entry) =>
						entry.uid === "calendar"
							? {
									...entry,
									lighting: {
										...lighting,
										phases: [],
									},
								}
							: entry,
					),
				},
			},
			{
				field: [
					"atmosphereUid",
				],
				config: {
					...saved,
					atmospheres: saved.atmospheres.filter(({ uid }) => uid !== "calendar"),
				},
			},
			{
				field: [
					"space",
					"spaceUid",
				],
				config: {
					...saved,
					spaces: saved.spaces.filter(({ uid }) => uid !== "remote"),
				},
			},
		];
		for (const candidate of candidates.filter(
			({ field }) => phaseUid !== undefined || field[0] !== "phaseUid",
		))
			await expect(
				Effect.runPromise(
					repository.replaceConfigFx({
						projectId: created.projectId,
						expectedRevision: created.revision,
						config: candidate.config,
					}),
				),
			).rejects.toThrow(
				JSON.stringify([
					...rulePath,
					...candidate.field,
				]),
			);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(
			created,
		);
		if (phaseUid === undefined) {
			const savedWithoutPhases = await Effect.runPromise(
				repository.replaceConfigFx({
					projectId: created.projectId,
					expectedRevision: created.revision,
					config: candidates[0]!.config,
				}),
			);
			const reloaded = await Effect.runPromise(repository.readProjectFx(created.projectId));
			if (reloaded === null) throw new Error("Saved project is missing");
			expect(reloaded.config).toEqual(savedWithoutPhases.config);
			expect(reloaded.revision).toBe(savedWithoutPhases.revision);
			expect(
				reloaded.config.atmospheres.find(({ uid }) => uid === "calendar")?.lighting.phases,
			).toEqual([]);
			expect(readAtmosphereRuleReferencesFn(reloaded.config, "calendar")).toMatchObject([
				{
					phaseUid: undefined,
				},
			]);
		}
	}
});
