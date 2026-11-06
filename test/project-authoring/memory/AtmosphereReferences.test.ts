import { Effect } from "effect";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { readAtmosphereRuleReferencesFn } from "~/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("protects the exact point, Atmosphere and named Space referenced by Item or Space Rules", async () => {
	for (const ownerKind of [
		"item",
		"space",
	] as const) {
		const config = structuredClone(studioTestPayload.config);
		const point = DefaultAtmosphereLighting.frames[0];
		if (point === undefined) throw new Error("Missing default Atmosphere point");
		// The same local point UID in a different Atmosphere cannot satisfy this reference.
		const lighting = {
			shadowCapacity: 1,
			frames: [
				point,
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
						type: "atmosphere-point",
						space: {
							type: "space",
							spaceUid: "remote",
						},
						atmosphereUid: "calendar",
						pointUid: point.uid,
						not: false,
					},
				],
			},
		} satisfies ConditionSchema.Type;
		const conditions =
			ownerKind === "item" ? config.items.water.conditions : config.spaces[0].conditions;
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
				ownerKind,
				conditionUid: condition.uid,
				ruleSetUid: "group:calendar",
				pointUid: point.uid,
			},
		]);
		const saved = serializeGameConfigFn(created.config);
		const rulePath = [
			...(ownerKind === "item"
				? [
						"items",
						"water",
					]
				: [
						"spaces",
						0,
					]),
			"conditions",
			conditionIndex,
			"root",
			"children",
			0,
		];
		const candidates = [
			{
				field: [
					"pointUid",
				],
				config: {
					...saved,
					atmospheres: saved.atmospheres.map((entry) =>
						entry.uid === "calendar"
							? {
									...entry,
									lighting: {
										...lighting,
										frames: [],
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
		for (const candidate of candidates)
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
	}
});
