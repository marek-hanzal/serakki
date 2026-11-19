import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { expect, it } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

it("rejects Item resource admission in both memory write paths without mutating the canonical project or resource bodies", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	const resources = repository.readResourcesFn();
	const water = requireConfigItem(project.config, U.water);
	const invalidArtworkItem: typeof water = {
		...water,
		production: {
			lines: [
				{
					uid: 2001,
					title: "Icon",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 0,
					ui: "default",
					artwork: U.hero,
				},
			],
		},
	};
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
					...water,
					uid: 2002,
					...timeConditions({
						daytime: 2601,
						daytimeRuleSet: 2602,
						nighttime: 2603,
						nighttimeRuleSet: 2604,
					}),
					artwork: {
						...water.artwork,
						materialUid: U.water,
					},
				},
			}),
		),
	).rejects.toThrow('["items","2002","artwork","materialUid"]');
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: invalidArtworkItem,
			}),
		),
	).rejects.toThrow("resource 401 must be artwork, but its type is image");
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					items: {
						[U.water]: invalidArtworkItem,
					},
				},
			}),
		),
	).rejects.toThrow("resource 401 must be artwork, but its type is image");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(repository.readResourcesFn()).toEqual(resources);
	const repaired = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...water,
				uid: 2002,
				...timeConditions({
					daytime: 2601,
					daytimeRuleSet: 2602,
					nighttime: 2603,
					nighttimeRuleSet: 2604,
				}),
			},
		}),
	);
	expect(repaired.revision).toBeGreaterThan(project.revision);
});

it("guards Material and map deletion and rejects Image maps without publishing a partial edit", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const material = {
		...createTestMaterial(2101, U.waterArtwork),
		normal: {
			artworkUid: 2102,
			strength: 1,
			influence: 0.6,
		},
		roughness: {
			artworkUid: 2102,
			factor: 0.8,
		},
		metallic: {
			artworkUid: 2102,
			factor: 0.4,
		},
		specular: {
			artworkUid: 2102,
			factor: 1,
		},
		emissive: {
			artworkUid: 2102,
			color: "#FFFFFF",
			intensity: 2,
			bloom: {
				intensity: 0.5,
				radius: 0.2,
			},
		},
		glow: {
			scale: 1,
			artworkUid: 2102,
			color: "#FFFFFF",
			intensity: 1,
			offset: {
				x: 100,
				y: -100,
			},
			bloom: {
				intensity: 0.5,
				radius: 0.2,
			},
		},
	};
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...studioTestPayload.config,
				materials: [
					createTestMaterial(2103, U.waterArtwork),
					material,
				],
				items: {
					[U.water]: {
						...studioTestPayload.config.items[U.water],
						artwork: {
							materialUid: 2103,
							scale: 0.8,
							alternatives: [
								{
									conditionUid: U.daytime,
									materialUid: material.uid,
								},
							],
						},
					},
				},
			},
			resources: [
				...studioTestPayload.resources,
				{
					uid: 2102,
					type: "artwork",
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	const config = serializeGameConfigFn(project.config);
	for (const channel of [
		"artworkUid",
		"normal",
	] as const) {
		const invalid =
			channel === "artworkUid"
				? {
						...material,
						artworkUid: U.hero,
					}
				: {
						...material,
						[channel]: {
							...material[channel],
							artworkUid: U.hero,
						},
					};
		await expect(
			Effect.runPromise(
				repository.replaceConfigFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: {
						...config,
						materials: [
							createTestMaterial(2103, U.waterArtwork),
							invalid,
						],
					},
				}),
			),
		).rejects.toThrow("resource 401 must be artwork, but its type is image");
	}
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...config,
					materials: config.materials.filter(({ uid }) => uid !== material.uid),
				},
			}),
		),
	).rejects.toThrow("Material 2101 does not exist");
	await expect(
		Effect.runPromise(
			repository.deleteResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: 2102,
			}),
		),
	).rejects.toThrow("still referenced in 6 places");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const repaired = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...config,
				materials: [
					createTestMaterial(2103, U.waterArtwork),
					createTestMaterial(material.uid, material.artworkUid),
				],
			},
		}),
	);
	const deleted = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: project.projectId,
			expectedRevision: repaired.revision,
			resourceUid: 2102,
		}),
	);
	expect(deleted.resources.some(({ uid }) => uid === 2102)).toBe(false);
});

it("admits unresolved description images while guarding live translated images against deletion", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: [
				...studioTestPayload.resources,
				{
					uid: 2201,
					type: "image",
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	const description = "![Missing](image:999994) ![Wrong type](image:402)";
	const updated = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...requireConfigItem(project.config, U.water),
				description,
			},
		}),
	);
	expect(requireConfigItem(updated.config, U.water).description).toBe(description);
	const replacement = `${description}\n\n![Another](artwork:999995)`;
	const config = serializeGameConfigFn(updated.config);
	const replaced = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: updated.projectId,
			expectedRevision: updated.revision,
			config: {
				...config,
				items: {
					[U.water]: {
						...config.items[U.water],
						description: replacement,
					},
				},
				translations: {
					cs: [
						{
							target: {
								type: "item",
								itemUid: U.water,
								field: "description",
							},
							value: replacement,
							translation: "![Mapa](image:2201)",
						},
					],
				},
			},
		}),
	);
	expect(requireConfigItem(replaced.config, U.water).description).toBe(replacement);
	await expect(
		Effect.runPromise(
			repository.deleteResourceFx({
				projectId: replaced.projectId,
				expectedRevision: replaced.revision,
				resourceUid: 2201,
			}),
		),
	).rejects.toThrow("still referenced");
	const changed = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: replaced.projectId,
			expectedRevision: replaced.revision,
			item: {
				...requireConfigItem(replaced.config, U.water),
				description: `${replacement}\n\nChanged.`,
			},
		}),
	);
	const deleted = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: changed.projectId,
			expectedRevision: changed.revision,
			resourceUid: 2201,
		}),
	);
	expect(deleted.resources.some(({ uid }) => uid === 2201)).toBe(false);
});

it.each([
	"music",
	"sfx",
	"cursor",
] as const)(
	"rejects an invalid root %s reference without publishing memory state",
	async (kind) => {
		const repository = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				projects: [],
			}),
		);
		const project = await Effect.runPromise(
			repository.createProjectFx({
				...studioTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		const resources = repository.readResourcesFn();
		const uid = kind === "music" ? 999991 : U.hero;
		const patch = match(kind)
			.with("music", () => ({
				music: {
					defaultPlaylistUid: 2501,
					playlists: {
						[2501]: {
							title: "Start",
							tracks: [
								uid,
							],
						},
					},
				},
			}))
			.with("cursor", () => ({
				cursors: {
					wait: {
						artwork: uid,
						hotspotX: 0,
						hotspotY: 0,
					},
				},
			}))
			.with("sfx", () => ({
				sfx: {
					events: {
						"item:moved": uid,
					},
				},
			}))
			.exhaustive();
		const rejected = await Effect.runPromise(
			repository
				.replaceConfigFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: {
						...serializeGameConfigFn(project.config),
						...patch,
					},
				})
				.pipe(Effect.result),
		);
		if (rejected._tag !== "Failure")
			throw new Error("Invalid root resource reference was saved.");
		expect(rejected.failure.operation).toBe("replace-config");
		expect(rejected.failure.message).toContain(
			match(kind)
				.with("music", () => '["music","playlists","2501","tracks",0]')
				.with("cursor", () => '["cursors","wait","artwork"]')
				.with("sfx", () => '["sfx","events","item:moved"]')
				.exhaustive(),
		);
		expect(rejected.failure.message).toContain(
			uid === U.hero ? "but its type is image" : "but does not exist",
		);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
		if (kind === "music") {
			await expect(
				Effect.runPromise(
					repository.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							music: {
								playlists: {
									[2502]: {
										title: "Night",
										tracks: [
											U.hero,
										],
									},
								},
							},
						},
					}),
				),
			).rejects.toThrow(
				'["music","playlists","2502","tracks",0]: resource 401 must be music, but its type is image',
			);
			expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
				project,
			);
		}
		expect(repository.readResourcesFn()).toEqual(resources);
	},
);

it("preserves unchanged unfinished audio sections while admitting typed repairs and empty clears", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...studioTestPayload.config,
				music: {
					defaultPlaylistUid: 2501,

					playlists: {
						[2501]: {
							title: "Start",
							tracks: [
								999992,
							],
						},

						[2503]: {
							title: "Unfinished",
							tracks: [
								999993,
							],
						},
					},
				},
				sfx: {
					events: {
						"item:moved": U.hero,
					},
				},
			},
			resources: [
				...studioTestPayload.resources,
				{
					uid: 2401,
					type: "music",
					bytes: createTestOggOpusBytesFn(),
				},
				{
					uid: 2402,
					type: "sfx",
					bytes: createTestOggOpusBytesFn(),
				},
			],
		}),
	);
	const resources = repository.readResourcesFn();
	const unrelated = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				meta: {
					...project.config.meta,
					title: "Keep working",
				},
			},
		}),
	);
	expect(unrelated.config.music).toEqual(project.config.music);
	expect(unrelated.config.sfx).toEqual(project.config.sfx);
	const named = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: unrelated.revision,
			config: {
				...serializeGameConfigFn(unrelated.config),
				music: {
					defaultPlaylistUid: 2501,

					playlists: {
						[2501]: {
							title: "Start",
							tracks: unrelated.config.music?.playlists[2501]?.tracks ?? [],
						},

						[2503]: {
							title: "Unfinished renamed",
							tracks: [
								999993,
							],
						},
						[2504]: {
							title: "Garden",
							tracks: [
								2401,
							],
						},
					},
				},
			},
		}),
	);
	expect(named.config.music?.playlists[2501]?.tracks).toEqual([
		999992,
	]);
	expect(named.config.music?.playlists?.[2503]).toEqual({
		title: "Unfinished renamed",
		tracks: [
			999993,
		],
	});
	const music = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: named.revision,
			config: {
				...serializeGameConfigFn(named.config),
				music: {
					...named.config.music,
					defaultPlaylistUid: 2501,
					playlists: {
						...named.config.music?.playlists,
						[2501]: {
							title: "Start",
							tracks: [
								2401,
							],
						},
					},
				},
			},
		}),
	);
	expect(music.config.music?.playlists[2501]?.tracks).toEqual([
		2401,
	]);
	expect(music.config.sfx).toEqual(project.config.sfx);
	expect(music.config.music?.playlists[2503]).toEqual(named.config.music?.playlists[2503]);
	expect(music.config.music?.playlists[2504]).toEqual(named.config.music?.playlists[2504]);
	const sfx = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: music.revision,
			config: {
				...serializeGameConfigFn(music.config),
				sfx: {
					events: {
						"item:moved": 2402,
					},
				},
			},
		}),
	);
	expect(sfx.config.sfx?.events).toEqual({
		"item:moved": 2402,
	});
	const cleared = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: sfx.revision,
			config: {
				...serializeGameConfigFn(sfx.config),
				music: {
					playlists: {},
				},
				sfx: {
					events: {},
				},
			},
		}),
	);
	expect(cleared.config.music?.playlists).toEqual({});
	expect(cleared.config.sfx?.events).toEqual({});
	expect(repository.readResourcesFn()).toEqual(resources);
});

// A Material can be used solely by an Atmosphere; deletion must not leave a portable dangling reference.
it("guards a background-only Material assignment without publishing rejected edits", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const backgroundMaterial = createTestMaterial(2301, U.waterArtwork);
	const background: AtmosphereBackgroundSchema.Type = {
		visible: true,
		mode: "repeat",
		bloom: 1,
		materialUid: backgroundMaterial.uid,
		scale: 2,
		illumination: {
			color: "#FFFFFF",
			intensity: 0.5,
		},
		maxBrightness: 1,
		saturation: 1,
	};
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...studioTestPayload.config,
				materials: [
					...studioTestPayload.config.materials,
					backgroundMaterial,
				],
				atmospheres: [
					{
						uid: 2302,
						title: "Background room",
						lighting: {
							shadowCapacity: 1,
							phases: [
								{
									uid: 2303,
									title: "All day",
									time: 0,
									blend: {
										duration: 0,
									},
									frame: {
										maxBrightness: 0,
										bloom: 0,
										saturation: 1,
										board: {
											color: "#FFFFFF",
											intensity: 0,
										},
										items: {
											color: "#FFFFFF",
											intensity: 0,
										},
										background,
									},
								},
							],
						},
					},
					...studioTestPayload.config.atmospheres,
				],
			},
			resources: studioTestPayload.resources,
		}),
	);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					materials: project.config.materials.filter(
						({ uid }) => uid !== backgroundMaterial.uid,
					),
				},
			}),
		),
	).rejects.toThrow('["atmospheres",0,"lighting","phases",0,"frame","background","materialUid"]');
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
