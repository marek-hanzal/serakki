import { Effect } from "effect";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

// A Rule-only calendar reference must block deletion even without a Space assignment.
it("rejects missing Atmosphere references from Item RuleSets without publishing or losing the valid selection", async () => {
	const source = structuredClone(studioTestPayload.config);
	source.atmospheres.push({
		uid: "calendar",
		title: "Calendar",
		lighting: DefaultAtmosphereLighting,
	});
	source.items.water.ruleSets.push(
		RuleSetSchema.parse({
			uid: "calendar",
			title: "Calendar",
			rules: [
				{
					type: "time-fact",
					atmosphereUid: "calendar",
					fact: "day",
					not: false,
				},
			],
		}),
	);
	const config = GameConfigSchema.parse(source);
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
			config,
		}),
	);
	const saved = serializeGameConfigFn(created.config);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: created.projectId,
				expectedRevision: created.revision,
				config: {
					...saved,
					atmospheres: saved.atmospheres.filter(({ uid }) => uid !== "calendar"),
				},
			}),
		),
	).rejects.toThrow(
		`items.water.ruleSets.${source.items.water.ruleSets.length - 1}.rules.0.atmosphereUid`,
	);
	expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(created);
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: created.projectId,
				expectedRevision: created.revision,
				item: {
					...saved.items.water,
					ruleSets: [
						RuleSetSchema.parse({
							uid: "bad",
							title: "Bad",
							rules: [
								{
									type: "time-fact",
									atmosphereUid: "absent",
									fact: "night",
									not: false,
								},
							],
						}),
					],
				},
			}),
		),
	).rejects.toThrow("atmosphereUid");
});
