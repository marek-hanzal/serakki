// long-file: 641 lines; what one memory commit admits, rejects and publishes.
import { Effect } from "effect";
import { expect, it } from "vitest";

import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	studioTestPayload,
	StudioTestUids,
} from "~test/project-authoring/support/studioTestPayload";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

const U = {
	...StudioTestUids,
	unfinished: 110,
	other: 111,
	badPlaylist: 112,
	unfinishedLine: 1101,
	sharedLine: 1102,
	badPlaylistLine: 1103,
	ambient: 1201,
	notAuthoredSpace: 2201,
	missingPlaylist: 2202,
	missingDefault: 2203,
	missingCondition: 2204,
	missingMaterial: 2205,
	variantMaterial: 2206,
	backgroundMaterial: 2207,
	backgroundPhase: 2208,
} as const;

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: studioTestPayload.config,
	resources: studioTestPayload.resources,
};

it("accepts exhausted seeds while rejecting Save without changing canonical Project or resource admission", async () => {
	const initial = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(initial.createProjectFx(creation));
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [
				{
					...project,
					updatedAtMs: Number.MAX_SAFE_INTEGER - 1,
					revision: Number.MAX_SAFE_INTEGER - 1,
				},
			],
			resources: initial.readResourcesFn(),
		}),
	);
	const finalCommit = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: Number.MAX_SAFE_INTEGER - 1,
			item: {
				...requireConfigItem(project.config, U.water),
				title: "Final revision",
			},
		}),
	);
	expect(finalCommit.revision).toBe(Number.MAX_SAFE_INTEGER);
	expect(ProjectCommitPayloadSchema.parse(serializeProjectFn(finalCommit)).revision).toBe(
		Number.MAX_SAFE_INTEGER,
	);
	const accepted = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (accepted === null) throw new Error("Exhausted revision must remain readable.");
	const resources = repository.readResourcesFn();
	const seeded = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [
				accepted,
			],
			resources,
		}),
	);
	const rejected = await Effect.runPromise(
		seeded
			.upsertItemFx({
				projectId: accepted.projectId,
				expectedRevision: accepted.revision,
				item: {
					...requireConfigItem(accepted.config, U.water),
					title: "Rejected revision",
				},
			})
			.pipe(Effect.result),
	);
	if (rejected._tag !== "Failure") throw new Error("Expected revision exhaustion.");
	expect(rejected.failure).toBeInstanceOf(ProjectRepositoryError);
	expect(rejected.failure.operation).toBe("upsert-item");
	expect(rejected.failure.cause).toBeUndefined();
	expect(await Effect.runPromise(seeded.readProjectFx(accepted.projectId))).toEqual(accepted);
	expect(seeded.readResourcesFn()).toEqual(resources);
});

it("serializes competing revision writes, drains idle, and detaches the successful commit", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const results = await Effect.runPromise(
		Effect.all(
			[
				"First",
				"Second",
			].map((title) =>
				repository
					.upsertItemFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						item: {
							...requireConfigItem(project.config, U.water),
							title,
						},
					})
					.pipe(Effect.result),
			),
			{
				concurrency: "unbounded",
			},
		),
	);
	expect(results.map((result) => result._tag).sort()).toEqual([
		"Failure",
		"Success",
	]);
	const rejected = results.find((result) => result._tag === "Failure");
	if (rejected?._tag !== "Failure") throw new Error("Expected revision rejection");
	expect(rejected.failure.reason).toBe("revision-conflict");
	const accepted = results.find((result) => result._tag === "Success");
	if (accepted?._tag !== "Success") throw new Error("Expected committed result");
	const committedTitle = requireConfigItem(accepted.success.config, U.water).title;
	const committedResources = structuredClone(accepted.success.resources);
	const resource = accepted.success.resources[0];
	if (resource === undefined) throw new Error("Missing committed resource.");
	resource.title = "Corrupted resource";
	if (resource.pack !== undefined) resource.pack.version = "Corrupted pack";
	requireConfigItem(accepted.success.config, U.water).title = "Corrupted return";
	await Effect.runPromise(repository.awaitIdleFx);
	const current = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (current === null) throw new Error("Missing project");
	expect(requireConfigItem(current.config, U.water).title).toBe(committedTitle);
	expect(current.resources).toEqual(committedResources);
	expect(current.revision).toBeGreaterThan(project.revision);
	// Create intent must refuse a live collision rather than reinterpret it as an update.
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: current.revision,
				createOnly: true,
				item: {
					...requireConfigItem(current.config, U.water),
					title: "Must not replace",
				},
			}),
		),
	).rejects.toThrow(`Item ${U.water} already exists.`);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(current);
});

it("rejects dangling Game references, wrong-type resources, global line collisions and changed broken Space references while allowing unrelated unfinished drafts", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const missingSpaceItem = ItemSchema.parse({
		...creation.config.items[U.water],
		uid: U.unfinished,
		...timeConditions({
			daytime: 3101,
			daytimeRuleSet: 3102,
			nighttime: 3103,
			nighttimeRuleSet: 3104,
		}),
		artwork: {
			...creation.config.items[U.water].artwork,
			alternatives: [
				{
					conditionUid: 3101,
					materialUid: U.variantMaterial,
				},
			],
		},
		production: {
			lines: [
				{
					...ProductionLineSchema.parse({
						runtimeMs: 0,
						title: "Test line",
						input: [],
						uid: U.unfinishedLine,
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 100,
											outcome: [
												{
													type: "space-reset",
													spaceUid: U.notAuthoredSpace,
												},
											],
										},
									],
								},
							],
						},
					}),
					uid: U.unfinishedLine,
					runtimeMs: 0,
					ui: "default",
				},
			],
		},
	});
	const water = creation.config.items[U.water];
	// Game reference admission guards both whole-project write paths.
	const danglingAppearance = {
		...water.artwork,
		alternatives: [
			{
				conditionUid: U.missingCondition,
				materialUid: water.artwork.materialUid,
			},
		],
	};
	const danglingAppearancePath = `["items","${U.water}","artwork","alternatives",0,"conditionUid"]`;
	await expect(
		Effect.runPromise(
			repository.createProjectFx({
				...creation,
				config: {
					...creation.config,
					items: {
						[U.water]: {
							...water,
							artwork: danglingAppearance,
						},
					},
				},
			}),
		),
	).rejects.toThrow(danglingAppearancePath);
	expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([]);
	const [phase] = DefaultAtmosphereLighting.phases;
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			config: {
				...creation.config,
				// Each added Material has one user: an appearance variant or an Atmosphere background.
				materials: [
					...creation.config.materials,
					createTestMaterial(U.variantMaterial, U.waterArtwork),
					createTestMaterial(U.backgroundMaterial, U.waterArtwork),
				],
				atmospheres: creation.config.atmospheres.map((atmosphere) => ({
					...atmosphere,
					lighting: {
						...atmosphere.lighting,
						phases: [
							{
								...phase,
								uid: U.backgroundPhase,
								frame: {
									...phase.frame,
									background: {
										visible: true,
										mode: "repeat",
										bloom: 1,
										materialUid: U.backgroundMaterial,
										scale: 2,
										illumination: {
											color: "#FFFFFF",
											intensity: 0.5,
										},
										maxBrightness: 1,
										saturation: 1,
									},
								},
							},
						],
					},
				})),
				music: {
					playlists: {
						[U.ambient]: {
							title: "Ambient",
							tracks: [],
						},
					},
				},
				items: {
					...creation.config.items,
					[U.unfinished]: missingSpaceItem,
				},
			},
		}),
	);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					spaces: project.config.spaces.filter(
						({ uid }) => uid !== project.config.start.currentSpaceUid,
					),
				},
			}),
		),
	).rejects.toBeInstanceOf(ProjectRepositoryError);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const withoutPlacedItem = serializeGameConfigFn(project.config);
	delete withoutPlacedItem.items[U.water];
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: withoutPlacedItem,
			}),
		),
	).rejects.toBeInstanceOf(ProjectRepositoryError);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const first = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...requireConfigItem(project.config, U.water),

				production: {
					lines: [
						{
							...ProductionLineSchema.parse({
								runtimeMs: 0,
								title: "Test line",
								input: [],
								uid: U.sharedLine,
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											roll: [
												{
													chance: 100,
													outcome: [
														{
															type: "space-reset",
															spaceUid: U.initial,
														},
														{
															type: "playlist",
															playlistUid: U.ambient,
														},
													],
												},
											],
										},
									],
								},
							}),
							uid: U.sharedLine,
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
			},
		}),
	);
	const current = await Effect.runPromise(repository.readProjectFx(project.projectId));
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...requireConfigItem(first.config, U.water),
					uid: U.other,
					...timeConditions({
						daytime: 3201,
						daytimeRuleSet: 3202,
						nighttime: 3203,
						nighttimeRuleSet: 3204,
					}),
				},
			}),
		),
	).rejects.toThrow(`Line UID ${U.sharedLine} is duplicated across the project.`);
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...missingSpaceItem,
					title: "Changed unfinished",
				},
			}),
		),
	).rejects.toThrow(`space ${U.notAuthoredSpace} does not exist`);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				config: {
					...serializeGameConfigFn(first.config),
					spaces: [],
				},
			}),
		),
	).rejects.toThrow(`space ${U.initial} does not exist`);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				config: {
					...serializeGameConfigFn(first.config),
					music: {
						playlists: {},
					},
				},
			}),
		),
	).rejects.toThrow(`playlist ${U.ambient} does not exist`);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				config: {
					...serializeGameConfigFn(first.config),
					music: {
						...first.config.music,
						playlists: first.config.music?.playlists ?? {},
						defaultPlaylistUid: U.missingDefault,
					},
				},
			}),
		),
	).rejects.toThrow('["music","defaultPlaylistUid"]');
	const firstConfig = serializeGameConfigFn(first.config);
	const firstWater = requireConfigItem(first.config, U.water);
	const waterPath = `["items","${U.water}"`;
	// Each write path must keep its own reference guards; the form does not check Materials.
	const items = [
		{
			item: {
				...firstWater,
				artwork: danglingAppearance,
			},
			message: danglingAppearancePath,
		},
		{
			item: {
				...firstWater,
				artwork: {
					...firstWater.artwork,
					materialUid: U.missingMaterial,
				},
			},
			message: `${waterPath},"artwork","materialUid"]: Material ${U.missingMaterial} does not exist`,
		},
		{
			item: {
				...firstWater,
				production: {
					lines:
						firstWater.production?.lines.map((line) => ({
							...line,
							artwork: U.hero,
						})) ?? [],
				},
			},
			message: `${waterPath},"production","lines",0,"artwork"]: resource ${U.hero} must be artwork`,
		},
	];
	const withoutMaterialFn = (materialUid: number) => ({
		...firstConfig,
		materials: firstConfig.materials.filter(({ uid }) => uid !== materialUid),
	});
	const writes = [
		...items.map(({ item, message }) => ({
			writeFx: repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item,
			}),
			message,
		})),
		...[
			...items.map(({ item, message }) => ({
				config: {
					...firstConfig,
					items: {
						...firstConfig.items,
						[U.water]: item,
					},
				},
				message,
			})),
			{
				config: withoutMaterialFn(U.variantMaterial),
				message: `["items","${U.unfinished}","artwork","alternatives",0,"materialUid"]: Material ${U.variantMaterial} does not exist`,
			},
			{
				config: withoutMaterialFn(U.backgroundMaterial),
				message: `["atmospheres",0,"lighting","phases",0,"frame","background","materialUid"]: Material ${U.backgroundMaterial} does not exist`,
			},
		].map(({ config, message }) => ({
			writeFx: repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				config,
			}),
			message,
		})),
	];
	for (const { writeFx, message } of writes) {
		await expect(Effect.runPromise(writeFx)).rejects.toThrow(message);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			current,
		);
	}
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...requireConfigItem(first.config, U.water),
					uid: U.badPlaylist,
					...timeConditions({
						daytime: 3301,
						daytimeRuleSet: 3302,
						nighttime: 3303,
						nighttimeRuleSet: 3304,
					}),
					production: {
						lines: [
							{
								...ProductionLineSchema.parse({
									runtimeMs: 0,
									title: "Test line",
									input: [],
									uid: U.badPlaylistLine,
									outcome: {
										type: "roll-set",
										sets: [
											{
												type: "roll",
												weight: 1,
												roll: [
													{
														chance: 100,
														outcome: [
															{
																type: "playlist",
																playlistUid: U.missingPlaylist,
															},
														],
													},
												],
											},
										],
									},
								}),
								uid: U.badPlaylistLine,
								runtimeMs: 0,
								ui: "default",
							},
						],
					},
				},
			}),
		),
	).rejects.toThrow(`playlist ${U.missingPlaylist} does not exist`);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(current);
});

it("applies authoritative force-delete cleanup in one commit after guarded delete rejects", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	await expect(
		Effect.runPromise(
			repository.deleteItemFx({
				projectId: project.projectId,
				itemUid: U.water,
				expectedRevision: project.revision,
				force: false,
			}),
		),
	).rejects.toThrow("still referenced");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const deleted = await Effect.runPromise(
		repository.deleteItemFx({
			projectId: project.projectId,
			itemUid: U.water,
			expectedRevision: project.revision,
			force: true,
		}),
	);
	expect(deleted.config.itemById.has(U.water)).toBe(false);
	expect(deleted.config.spaces?.[0]?.board).toEqual([]);
});
