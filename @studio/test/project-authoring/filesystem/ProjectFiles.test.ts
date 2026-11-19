import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect, FileSystem, PlatformError } from "effect";
import { afterEach, expect, it } from "vitest";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { readProjectFilesFx } from "~studio/project-authoring/fx/readProjectFilesFx";
import {
	studioTestPayload,
	StudioTestUids,
} from "~test/project-authoring/support/studioTestPayload";
import { createProjectFilesHarness } from "./ProjectFiles.test/harness";

const harnesses: Array<Awaited<ReturnType<typeof createProjectFilesHarness>>> = [];
afterEach(async () => {
	for (const harness of harnesses.splice(0)) await harness.close();
});
const initial = {
	version: parseVersionFn(studioTestPayload.version),
	revision: 1,
	config: studioTestPayload.config,
	resources: studioTestPayload.resources,
};

it("propagates unreadable project snapshots rather than materializing an empty project", async () => {
	const harness = await createProjectFilesHarness();
	harnesses.push(harness);
	await harness.write(initial);
	const target = join(harness.root, "project.json");
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(TestNodeServicesLayer)),
	);
	const denied = PlatformError.systemError({
		_tag: "PermissionDenied",
		module: "FileSystem",
		method: "readFileString",
		pathOrDescriptor: target,
	});
	await expect(
		Effect.runPromise(
			readProjectFilesFx(harness.root).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...native,
					readFileString: (path, options) =>
						path === target
							? Effect.fail(denied)
							: native.readFileString(path, options),
				}),
				Effect.provide(TestNodeServicesLayer),
			),
		),
	).rejects.toBe(denied);
});

it("round-trips one complete authored snapshot, typed media and exact IDs while preserving unrelated entries", async () => {
	const harness = await createProjectFilesHarness();
	harnesses.push(harness);
	await harness.write(initial);
	const target = join(harness.root, "project.json");
	const snapshot = JSON.parse(await readFile(target, "utf8"));
	expect(snapshot).toMatchObject({
		serakki: SerakkiAppVersion,
		revision: initial.revision,
		version: initial.version,
		config: initial.config,
		notes: {},
	});
	expect((await harness.read()).resources).toEqual(
		initial.resources.map(({ uid, type, bytes }) => ({
			uid,
			type,
			title: String(uid),
			size: bytes.byteLength,
			version: expect.any(String),
			pack: {
				size: bytes.byteLength,
				version: expect.any(String),
			},
		})),
	);
	await mkdir(join(harness.root, ".git"));
	await writeFile(join(harness.root, ".git", "config"), "keep-git");
	await writeFile(join(harness.root, "unrelated.txt"), "keep-unrelated");
	await writeFile(target, "partial");
	await rm(join(harness.root, "artwork", `${StudioTestUids.waterArtwork}.avif`));
	const water = initial.config.items[StudioTestUids.water];
	const nextUid = 0xffff_ff00;
	const next = {
		...initial,
		revision: 2,
		config: {
			...initial.config,
			items: {
				[nextUid]: {
					...water,
					uid: nextUid,
					title: "Fresh water",
				},
			},
		},
	};
	await harness.write(next, initial);
	expect((await harness.read()).config.items[nextUid]).toEqual(next.config.items[nextUid]);
	const saved = JSON.parse(await readFile(target, "utf8"));
	expect(saved).toMatchObject({
		serakki: SerakkiAppVersion,
		revision: next.revision,
	});
	expect(saved.config.items).not.toHaveProperty(String(StudioTestUids.water));
	await expect(readFile(join(harness.root, ".git", "config"), "utf8")).resolves.toBe("keep-git");
	await expect(readFile(join(harness.root, "unrelated.txt"), "utf8")).resolves.toBe(
		"keep-unrelated",
	);
});
