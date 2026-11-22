// long-file: 398 lines; what one memory commit admits, rejects and publishes.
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
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

const U = {
	...StudioTestUids,
	unfinished: 110,
	other: 111,
	sharedLine: 1102,
	ambient: 1201,
	missingDefault: 2203,
	missingCondition: 2204,
	missingItem: 2205,
} as const;

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: studioTestPayload.config,
	resources: studioTestPayload.resources,
};

// An unfinished Board keeps a cell for a missing Item after the placed Water cell.
const brokenCell = {
	itemUid: U.missingItem,
	x: 1,
	y: 0,
};
const unfinishedSpaces = creation.config.spaces.map((space) =>
	space.uid === U.initial
		? {
				...space,
				board: [
					...space.board,
					brokenCell,
				],
			}
		: space,
);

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

it("admits edits and a Space rename beside unfinished references while rejecting stranded playlists and Line UID collisions", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const water = creation.config.items[U.water];
	const unfinished = ItemSchema.parse({
		...water,
		uid: U.unfinished,
		...timeConditions({
			daytime: 3101,
			daytimeRuleSet: 3102,
			nighttime: 3103,
			nighttimeRuleSet: 3104,
		}),
		artwork: {
			...water.artwork,
			alternatives: [
				{
					conditionUid: U.missingCondition,
					materialUid: water.artwork.materialUid,
				},
			],
		},
	});
	// Creation checks identity only, like opening a project that keeps unfinished references.
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			config: {
				...creation.config,
				spaces: unfinishedSpaces,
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
					[U.unfinished]: unfinished,
				},
			},
		}),
	);
	const sharedLine = ProductionLineSchema.parse({
		runtimeMs: 0,
		title: "Test line",
		input: [],
		uid: U.sharedLine,
		outcome: {
			type: "sequence",
			outcome: [
				{
					type: "playlist",
					playlistUid: U.ambient,
				},
			],
		},
	});
	const first = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...requireConfigItem(project.config, U.water),
				production: {
					lines: [
						sharedLine,
					],
				},
			},
		}),
	);
	const edited = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: first.revision,
			item: {
				...unfinished,
				title: "Changed unfinished",
			},
		}),
	);
	const editedConfig = serializeGameConfigFn(edited.config);
	const renamed = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: edited.revision,
			config: {
				...editedConfig,
				spaces: editedConfig.spaces.map((space) =>
					space.uid === U.initial
						? {
								...space,
								title: "Renamed initial",
							}
						: space,
				),
			},
		}),
	);
	const current = await Effect.runPromise(repository.readProjectFx(project.projectId));
	const config = serializeGameConfigFn(renamed.config);
	const writes = [
		{
			writeFx: repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: renamed.revision,
				item: {
					...requireConfigItem(renamed.config, U.water),
					uid: U.other,
					...timeConditions({
						daytime: 3201,
						daytimeRuleSet: 3202,
						nighttime: 3203,
						nighttimeRuleSet: 3204,
					}),
				},
			}),
			message: `Line UID ${U.sharedLine} is duplicated across the project.`,
		},
		{
			writeFx: repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: renamed.revision,
				config: {
					...config,
					music: {
						playlists: {},
					},
				},
			}),
			message: `missing playlist ${U.ambient}`,
		},
		{
			writeFx: repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: renamed.revision,
				config: {
					...config,
					music: {
						playlists: config.music?.playlists ?? {},
						defaultPlaylistUid: U.missingDefault,
					},
				},
			}),
			message: '["music","defaultPlaylistUid"]',
		},
	];
	// Config saves pin their read revision only through this repository check.
	const stale = repository.replaceConfigFx({
		projectId: project.projectId,
		expectedRevision: edited.revision,
		config,
	});
	await expect(Effect.runPromise(stale)).rejects.toMatchObject({
		reason: "revision-conflict",
	});
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(current);
	for (const { writeFx, message } of writes) {
		await expect(Effect.runPromise(writeFx)).rejects.toThrow(message);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			current,
		);
	}
});

it("applies authoritative force-delete cleanup in one commit after guarded delete rejects, keeping a later broken cell", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			config: {
				...creation.config,
				spaces: unfinishedSpaces,
			},
		}),
	);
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
	expect(deleted.config.spaces?.[0]?.board).toEqual([
		brokenCell,
	]);
});
