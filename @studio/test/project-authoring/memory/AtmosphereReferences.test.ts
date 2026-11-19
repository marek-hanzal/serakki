import type { z } from "zod";
import { match } from "ts-pattern";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { readAtmosphereRuleReferencesFn } from "~studio/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";

it("protects the exact phase, Atmosphere and named Space referenced by Item Rules", async () => {
	for (const phaseUid of [
		undefined,
		2003,
	]) {
		const config = structuredClone(studioTestPayload.config);
		const originalPhase = DefaultAtmosphereLighting.phases[0];
		const phase =
			originalPhase === undefined
				? undefined
				: {
						...originalPhase,
						uid: 2003,
					};
		if (phase === undefined) throw new Error("Missing default Atmosphere phase");
		// A phase can exist under only one Atmosphere; the rejected edit moves it to the wrong owner.
		const lighting = {
			shadowCapacity: 1,
			phases: [
				phase,
			],
		};
		config.atmospheres.push(
			{
				uid: 2001,
				title: "Calendar",
				lighting,
			},
			{
				uid: 2002,
				title: "Other",
				lighting: {
					...lighting,
					phases: [
						{
							...phase,
							uid: 2004,
						},
					],
				},
			},
		);
		const condition = {
			uid: 2005,
			title: "Calendar",
			root: {
				type: "group",
				operator: "and",
				uid: 2006,
				title: "Calendar group",
				children: [
					{
						type: "atmosphere-phase",
						space: {
							type: "space",
							spaceUid: U.remote,
						},
						atmosphereUid: 2001,
						phaseUid,
						not: false,
					},
				],
			},
		} satisfies z.infer<typeof ConditionSchema>;
		const conditions = config.items[U.water].conditions;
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
		expect(readAtmosphereRuleReferencesFn(created.config, 2001)).toMatchObject([
			{
				ownerKind: "item",
				conditionUid: condition.uid,
				ruleSetUid: 2006,
				phaseUid,
			},
		]);
		const saved = serializeGameConfigFn(created.config);
		const rulePath = [
			"items",
			String(U.water),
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
						match(entry)
							.with(
								{
									uid: 2001,
								},
								(calendar) => ({
									...calendar,
									lighting: {
										...lighting,
										phases: [],
									},
								}),
							)
							.with(
								{
									uid: 2002,
								},
								(other) => ({
									...other,
									lighting,
								}),
							)
							.otherwise((unchanged) => unchanged),
					),
				},
			},
			{
				field: [
					"atmosphereUid",
				],
				config: {
					...saved,
					atmospheres: saved.atmospheres.filter(({ uid }) => uid !== 2001),
				},
			},
			{
				field: [
					"space",
					"spaceUid",
				],
				config: {
					...saved,
					spaces: saved.spaces.filter(({ uid }) => uid !== U.remote),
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
				reloaded.config.atmospheres.find(({ uid }) => uid === 2001)?.lighting.phases,
			).toEqual([]);
			expect(readAtmosphereRuleReferencesFn(reloaded.config, 2001)).toMatchObject([
				{
					phaseUid: undefined,
				},
			]);
		}
	}
});
