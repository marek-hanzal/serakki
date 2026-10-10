import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";

let closeFn: (() => Promise<void>) | undefined;
afterEach(async () => {
	await closeFn?.();
	closeFn = undefined;
});

it("detaches nested committed and read projections without weakening schema or revision admission", async () => {
	const harness = await createProjectTestHarness("serakki-projection-isolation-");
	closeFn = harness.close;
	const repository = await harness.openRepository();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...editorTestPayload,
			version: {
				major: 1,
				minor: 0,
			},
			resources: [
				...editorTestPayload.resources,
				{
					uid: "music-one",
					type: "music",
					bytes: createTestOggOpusBytesFn(),
				},
				{
					uid: "sfx-one",
					type: "sfx",
					bytes: createTestOggOpusBytesFn(),
				},
			],
		}),
	);
	const candidate = {
		...project.config,
		music: {
			playlist: [
				"music-one",
			],
		},
		sfx: {
			events: {
				"item:moved": "sfx-one",
			},
		},
	};
	const saved = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: serializeGameConfigFn(candidate),
		}),
	);
	const expected = structuredClone(saved.config);
	candidate.music.playlist.push("music:external");
	saved.config.music!.playlist.push("music:returned");
	requireConfigItem(saved.config, "water").artwork.default[0] = "artwork:external";
	saved.version.major++;
	const read = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(read?.config).toEqual(expected);
	expect(read?.version).toEqual(project.version);
	if (read === null) throw new Error("Project missing.");
	read.config.sfx!.events["item:moved"] = "sfx:external";
	read.config.music!.playlist.length = 0;
	const itemCandidate = {
		...requireConfigItem(expected, "water"),
		title: "Renamed",
	};
	const renamed = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: saved.revision,
			item: itemCandidate,
		}),
	);
	const persisted = structuredClone(renamed.config);
	itemCandidate.artwork.default[0] = "artwork:candidate";
	requireConfigItem(renamed.config, "water").artwork.default[0] = "artwork:returned";
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: saved.revision,
				item: {
					...requireConfigItem(expected, "water"),
					title: "Stale",
				},
			}),
		),
	).rejects.toThrow("changed from revision");
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: renamed.revision,
				item: {
					...requireConfigItem(expected, "water"),
					maxQueueSize: 0,
				},
			}),
		),
	).rejects.toThrow("invalid");
	const unknownFieldItem = {
		...requireConfigItem(persisted, "water"),
		unexpected: true,
	};
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: renamed.revision,
				item: unknownFieldItem,
			}),
		),
	).rejects.toMatchObject({
		operation: "upsert-item",
		message: "The Editor item is invalid.",
		cause: {
			issues: [
				{
					code: "unrecognized_keys",
					keys: [
						"unexpected",
					],
				},
			],
		},
	});
	await harness.closeRepository(repository);
	const reopened = await harness.openRepository();
	const final = await Effect.runPromise(reopened.readProjectFx(project.projectId));
	expect(final?.config).toEqual(persisted);
	expect(final?.revision).toBe(renamed.revision);
	expect(final?.version).toEqual(project.version);
});
