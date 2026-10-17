import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, PlatformError } from "effect";
import { afterEach, expect, it } from "vitest";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { readProjectFilesFx } from "~/project-authoring/filesystem/fx/readProjectFilesFx";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createProjectFilesHarness } from "./ProjectFiles.test/harness";

const harnesses: Array<Awaited<ReturnType<typeof createProjectFilesHarness>>> = [];
afterEach(async () => {
	for (const harness of harnesses.splice(0)) await harness.close();
});
const initial = {
	version: parseVersionFn(editorTestPayload.version),
	marker: {
		serakki: SerakkiAppVersion,
		revision: 1,
	},
	config: editorTestPayload.config,
	resources: editorTestPayload.resources,
};

it("propagates unreadable project snapshots rather than materializing an empty project", async () => {
	const harness = await createProjectFilesHarness();
	harnesses.push(harness);
	await harness.write(initial);
	const target = join(harness.root, "project.json");
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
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
				Effect.provide(NodeServices.layer),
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
		...initial.marker,
		version: initial.version,
		config: initial.config,
		notes: {},
	});
	expect((await harness.read()).resources).toEqual(
		initial.resources.map(({ uid, type, bytes }) => ({
			uid,
			type,
			title: uid,
			size: bytes.byteLength,
			version: expect.any(String),
		})),
	);
	await mkdir(join(harness.root, ".git"));
	await writeFile(join(harness.root, ".git", "config"), "keep-git");
	await writeFile(join(harness.root, "unrelated.txt"), "keep-unrelated");
	await writeFile(target, "partial");
	await rm(join(harness.root, "artwork", "item-water.avif"));
	const water = initial.config.items.water;
	const next = {
		...initial,
		marker: {
			...initial.marker,
			revision: 2,
		},
		config: {
			...initial.config,
			items: {
				["water.\ud800"]: {
					...water,
					uid: "water.\ud800",
					title: "Fresh water",
				},
			},
		},
	};
	await harness.write(next, initial);
	expect((await harness.read()).config.items["water.\ud800"]).toEqual(
		next.config.items["water.\ud800"],
	);
	expect(JSON.parse(await readFile(target, "utf8")).config.items).not.toHaveProperty("water");
	await expect(readFile(join(harness.root, ".git", "config"), "utf8")).resolves.toBe("keep-git");
	await expect(readFile(join(harness.root, "unrelated.txt"), "utf8")).resolves.toBe(
		"keep-unrelated",
	);
	await expect(access(join(harness.root, "game.json"))).rejects.toBeDefined();
	await expect(access(join(harness.root, "schema.json"))).rejects.toBeDefined();
	await expect(access(join(harness.root, "items"))).rejects.toBeDefined();
});

it.each([
	[
		"ore",
		"ORE",
	],
	[
		"café",
		"cafe\u0301",
	],
])(
	"rejects coalesced media deletion %s and addition %s before either filesystem operation",
	async (beforeUid, afterUid) => {
		const harness = await createProjectFilesHarness();
		harnesses.push(harness);
		const media = {
			uid: beforeUid,
			type: "artwork" as const,
			bytes: new Uint8Array([
				1,
				2,
				3,
			]),
		};
		const before = {
			...initial,
			resources: [
				...initial.resources,
				media,
			],
		};
		await harness.write(before);
		const target = join(harness.root, "project.json");
		const bytes = await readFile(target);
		const next = {
			...before,
			marker: {
				...before.marker,
				revision: 2,
			},
			resources: [
				...initial.resources,
				{
					...media,
					uid: afterUid,
					bytes: new Uint8Array([
						9,
					]),
				},
			],
		};
		await expect(harness.write(next, before)).rejects.toThrow("collide on this filesystem");
		expect(await readFile(target)).toEqual(bytes);
		expect(
			new Uint8Array(await readFile(join(harness.root, "artwork", `${beforeUid}.avif`))),
		).toEqual(media.bytes);
	},
);
