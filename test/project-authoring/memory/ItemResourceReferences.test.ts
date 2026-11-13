import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { expect, it } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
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
	const water = requireConfigItem(project.config, "water");
	const invalidArtworkItem: typeof water = {
		...water,
		production: {
			lines: [
				{
					uid: "icon-line",
					title: "Icon",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 0,
					ui: "default",
					artwork: "hero",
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
					uid: "new-overlay",
					artwork: {
						...water.artwork,
						materialUid: "water",
					},
				},
			}),
		),
	).rejects.toThrow('["items","new-overlay","artwork","materialUid"]');
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: invalidArtworkItem,
			}),
		),
	).rejects.toThrow("resource hero must be artwork, but its type is image");
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					items: {
						water: invalidArtworkItem,
					},
				},
			}),
		),
	).rejects.toThrow("resource hero must be artwork, but its type is image");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(repository.readResourcesFn()).toEqual(resources);
	const repaired = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...water,
				uid: "new-overlay",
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
		...createTestMaterial("surface:water", "item-water"),
		normal: {
			artworkUid: "surface-map",
			strength: 1,
			influence: 0.6,
		},
		roughness: {
			artworkUid: "surface-map",
			factor: 0.8,
		},
		metallic: {
			artworkUid: "surface-map",
			factor: 0.4,
		},
		specular: {
			artworkUid: "surface-map",
			factor: 1,
		},
		emissive: {
			artworkUid: "surface-map",
			color: "#FFFFFF",
			intensity: 2,
			bloom: {
				intensity: 0.5,
				radius: 0.2,
			},
		},
		glow: {
			scale: 1,
			artworkUid: "surface-map",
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
					createTestMaterial("fallback:water", "item-water"),
					material,
				],
				items: {
					water: {
						...studioTestPayload.config.items.water,
						artwork: {
							materialUid: "fallback:water",
							scale: 0.8,
							alternatives: [
								{
									conditionUid: "condition:daytime",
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
					uid: "surface-map",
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
						artworkUid: "hero",
					}
				: {
						...material,
						[channel]: {
							...material[channel],
							artworkUid: "hero",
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
							createTestMaterial("fallback:water", "item-water"),
							invalid,
						],
					},
				}),
			),
		).rejects.toThrow("resource hero must be artwork, but its type is image");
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
	).rejects.toThrow("Material surface:water does not exist");
	await expect(
		Effect.runPromise(
			repository.deleteResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: "surface-map",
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
					createTestMaterial("fallback:water", "item-water"),
					createTestMaterial(material.uid, material.artworkUid),
				],
			},
		}),
	);
	const deleted = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: project.projectId,
			expectedRevision: repaired.revision,
			resourceUid: "surface-map",
		}),
	);
	expect(deleted.resources.some(({ uid }) => uid === "surface-map")).toBe(false);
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
					uid: "description-map",
					type: "image",
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	const description = "![Missing](image:missing) ![Wrong type](image:item-water)";
	const updated = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...requireConfigItem(project.config, "water"),
				description,
			},
		}),
	);
	expect(requireConfigItem(updated.config, "water").description).toBe(description);
	const replacement = `${description}\n\n![Another](artwork:another-missing)`;
	const config = serializeGameConfigFn(updated.config);
	const replaced = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: updated.projectId,
			expectedRevision: updated.revision,
			config: {
				...config,
				items: {
					water: {
						...config.items.water,
						description: replacement,
					},
				},
				translations: {
					cs: [
						{
							target: {
								type: "item",
								itemUid: "water",
								field: "description",
							},
							value: replacement,
							translation: "![Mapa](image:description-map)",
						},
					],
				},
			},
		}),
	);
	expect(requireConfigItem(replaced.config, "water").description).toBe(replacement);
	await expect(
		Effect.runPromise(
			repository.deleteResourceFx({
				projectId: replaced.projectId,
				expectedRevision: replaced.revision,
				resourceUid: "description-map",
			}),
		),
	).rejects.toThrow("still referenced");
	const changed = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: replaced.projectId,
			expectedRevision: replaced.revision,
			item: {
				...requireConfigItem(replaced.config, "water"),
				description: `${replacement}\n\nChanged.`,
			},
		}),
	);
	const deleted = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: changed.projectId,
			expectedRevision: changed.revision,
			resourceUid: "description-map",
		}),
	);
	expect(deleted.resources.some(({ uid }) => uid === "description-map")).toBe(false);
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
		const uid = kind === "music" ? "missing-audio" : "hero";
		const patch = match(kind)
			.with("music", () => ({
				music: {
					defaultPlaylistUid: "start",
					playlists: {
						start: {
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
				.with("music", () => '["music","playlists","start","tracks",0]')
				.with("cursor", () => '["cursors","wait","artwork"]')
				.with("sfx", () => '["sfx","events","item:moved"]')
				.exhaustive(),
		);
		expect(rejected.failure.message).toContain(
			uid === "hero" ? "but its type is image" : "but does not exist",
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
									night: {
										title: "Night",
										tracks: [
											"hero",
										],
									},
								},
							},
						},
					}),
				),
			).rejects.toThrow(
				'["music","playlists","night","tracks",0]: resource hero must be music, but its type is image',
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
					defaultPlaylistUid: "start",

					playlists: {
						start: {
							title: "Start",
							tracks: [
								"missing-track",
							],
						},

						unfinished: {
							title: "Unfinished",
							tracks: [
								"missing-named-track",
							],
						},
					},
				},
				sfx: {
					events: {
						"item:moved": "hero",
					},
				},
			},
			resources: [
				...studioTestPayload.resources,
				{
					uid: "track",
					type: "music",
					bytes: createTestOggOpusBytesFn(),
				},
				{
					uid: "effect",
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
					defaultPlaylistUid: "start",

					playlists: {
						start: {
							title: "Start",
							tracks: unrelated.config.music?.playlists.start?.tracks ?? [],
						},

						unfinished: {
							title: "Unfinished renamed",
							tracks: [
								"missing-named-track",
							],
						},
						garden: {
							title: "Garden",
							tracks: [
								"track",
							],
						},
					},
				},
			},
		}),
	);
	expect(named.config.music?.playlists.start?.tracks).toEqual([
		"missing-track",
	]);
	expect(named.config.music?.playlists?.unfinished).toEqual({
		title: "Unfinished renamed",
		tracks: [
			"missing-named-track",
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
					defaultPlaylistUid: "start",
					playlists: {
						...named.config.music?.playlists,
						start: {
							title: "Start",
							tracks: [
								"track",
							],
						},
					},
				},
			},
		}),
	);
	expect(music.config.music?.playlists.start?.tracks).toEqual([
		"track",
	]);
	expect(music.config.sfx).toEqual(project.config.sfx);
	expect(music.config.music?.playlists.unfinished).toEqual(
		named.config.music?.playlists.unfinished,
	);
	expect(music.config.music?.playlists.garden).toEqual(named.config.music?.playlists.garden);
	const sfx = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: music.revision,
			config: {
				...serializeGameConfigFn(music.config),
				sfx: {
					events: {
						"item:moved": "effect",
					},
				},
			},
		}),
	);
	expect(sfx.config.sfx?.events).toEqual({
		"item:moved": "effect",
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
	const backgroundMaterial = createTestMaterial("background-only", "item-water");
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
						uid: "background-room",
						title: "Background room",
						lighting: {
							shadowCapacity: 1,
							phases: [
								{
									uid: "point-0",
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
