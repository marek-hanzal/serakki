import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { serializeProjectSnapshotFn } from "~/project-authoring/fn/serializeProjectSnapshotFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { createBuildFixtureFn } from "./createBrowserStudioBuildRepositoryFx.test/createBuildFixtureFn";

afterEach(() => vi.unstubAllGlobals());

describe("browser Studio Build preparation", () => {
	it("prepares native-equivalent config and selected source identities without fetching or resolving media", async () => {
		const fixture = createBuildFixtureFn();
		const authored = JSON.stringify(serializeProjectSnapshotFn(fixture.project, []));
		const artifact = await Effect.runPromise(fixture.buildFx);
		const native = await Effect.runPromise(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				yield* fs.writeFileString(path.join(root, "project.json"), authored);
				for (const resource of fixture.project.resources) {
					yield* fs.makeDirectory(path.join(root, resource.type), {
						recursive: true,
					});
					const extension =
						resource.type === "artwork" || resource.type === "image" ? "avif" : "ogg";
					yield* fs.writeFile(
						path.join(root, resource.type, `${resource.uid}.${extension}`),
						new Uint8Array(resource.size),
					);
					if (resource.pack !== undefined)
						yield* fs.writeFile(
							path.join(root, resource.type, `${resource.uid}.pack.avif`),
							new Uint8Array(resource.pack.size),
						);
				}
				const built = yield* buildGameDirectoryFx({
					input: root,
				});
				const pack = GamePackSchema.parse(
					JSON.parse(yield* fs.readFileString(path.join(built.build, "pack.json"))),
				);
				return {
					built,
					pack,
					source: yield* fs.readFileString(path.join(root, "project.json")),
				};
			}).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
		);
		const { resources: nativeResources, ...nativePack } = native.pack;
		expect(artifact.pack).toEqual(nativePack);
		expect(artifact.pack.config.items.water.lines[0].outcome?.type).toBe("sequence");
		expect(artifact.pack.config.spaces[0].lines[0].outcome?.type).toBe("sequence");
		expect(JSON.stringify(serializeProjectSnapshotFn(fixture.project, []))).toBe(authored);
		expect(native.source).toBe(authored);
		expect(artifact.resources).toEqual([
			{
				uid: "hero",
				type: "image",
				title: "Hero",
				size: 5,
				version: "hero-pack",
			},
			{
				uid: "item-water",
				type: "artwork",
				title: "Water",
				size: 8,
				version: "water-pack",
			},
			{
				uid: "theme",
				type: "music",
				title: "Theme",
				size: 3,
				version: "theme-source",
			},
			{
				uid: "detail",
				type: "music",
				title: "Detail",
				size: 4,
				version: "detail-source",
			},
			{
				uid: "night-theme",
				type: "music",
				title: "Night theme",
				size: 6,
				version: "night-theme-source",
			},
			{
				uid: "unassigned",
				type: "sfx",
				title: "Unassigned",
				size: 2,
				version: "sfx-source",
			},
		]);
		expect(artifact.resources.map(({ uid }) => uid)).toEqual(
			nativeResources.map(({ uid }) => uid),
		);
		expect(artifact.size).toBe(native.built.bytes);
		expect(artifact.contentHash).toBeUndefined();
		expect(artifact.pack.config).not.toHaveProperty("$schema");
		expect(artifact.resources.every((resource) => resource.hash === undefined)).toBe(true);
		expect(fixture.mediaFetchFn).not.toHaveBeenCalled();
		expect(fixture.readUrlFn).not.toHaveBeenCalled();
	});

	it("rejects semantic and typed resource errors through the canonical compiler before preparing an artifact", async () => {
		const fixture = createBuildFixtureFn();
		const authoredConfig = serializeGameConfigFn(fixture.project.config);
		const outcome = authoredConfig.items.water.lines[0].outcome;
		if (outcome?.type !== "roll-set" || outcome.sets[0].type !== "roll")
			throw new Error("Expected unoptimized source Rolls.");
		const leaf = outcome.sets[0].roll[0].outcome[0];
		const gates = readOutcomeConditionsFn(leaf);
		if (gates === undefined) throw new Error("Expected conditional fixture outcome.");
		Object.assign(leaf, {
			...gates,
			enable: "condition:missing",
		});
		fixture.state.current = {
			...fixture.project,
			config: prepareGameConfigFn({
				...authoredConfig,
				start: {
					...authoredConfig.start,
					currentSpaceUid: "room-9",
				},
			}),
			resources: fixture.project.resources.map((resource) =>
				resource.uid === "item-water"
					? {
							...resource,
							type: "image",
						}
					: resource,
			),
		};
		const failure = await Effect.runPromise(Effect.flip(fixture.buildFx));
		expect(failure.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: "start:invalid",
					source: "project.json",
				}),
				expect.objectContaining({
					code: "resource:type-mismatch",
					resourceUid: "item-water",
					source: "project.json",
				}),
				expect.objectContaining({
					referenceId: "condition:missing",
					source: "project.json",
					path: [
						"items",
						"water",
						"lines",
						0,
						"outcome",
						"sets",
						0,
						"roll",
						0,
						"outcome",
						0,
						"enable",
					],
				}),
			]),
		);
		expect(fixture.mediaFetchFn).not.toHaveBeenCalled();
		expect(fixture.readUrlFn).not.toHaveBeenCalled();
	});

	it("rejects a visual resource without prepared body metadata", async () => {
		const fixture = createBuildFixtureFn();
		fixture.state.current = {
			...fixture.project,
			resources: fixture.project.resources.map((resource) => ({
				...resource,
				pack: undefined,
			})),
		};
		await expect(Effect.runPromise(fixture.buildFx)).rejects.toThrow("has no prepared body");
		expect(fixture.mediaFetchFn).not.toHaveBeenCalled();
		expect(fixture.readUrlFn).not.toHaveBeenCalled();
	});

	it("rejects portable source-body aliases before accepting a cloud plan", async () => {
		const fixture = createBuildFixtureFn();
		fixture.state.current = {
			...fixture.project,
			resources: [
				...fixture.project.resources,
				{
					uid: "hero.pack",
					type: "image",
					title: "Colliding original",
					size: 1,
					version: "other-source",
					pack: {
						size: 1,
						version: "other-pack",
					},
				},
			],
		};
		const failure = await Effect.runPromise(Effect.flip(fixture.buildFx));
		expect(failure.diagnostics?.[0]).toMatchObject({
			code: "source:schema-invalid",
			issueCode: "resource-path-collision",
			source: "project.json",
			path: [
				"resources",
				fixture.project.resources.length,
				"uid",
			],
		});
		expect(fixture.mediaFetchFn).not.toHaveBeenCalled();
		expect(fixture.readUrlFn).not.toHaveBeenCalled();
	});

	it("rejects a same-revision config replacement before publishing the prepared artifact", async () => {
		const fixture = createBuildFixtureFn();
		fixture.readProjectFx.mockImplementationOnce(() => Effect.succeed(fixture.project));
		fixture.state.current = {
			...fixture.project,
			config: {
				...fixture.project.config,
				meta: {
					...fixture.project.config.meta,
					title: "Changed during Build",
				},
			},
		};
		await expect(Effect.runPromise(fixture.buildFx)).rejects.toThrow("The project changed");
	});
});
