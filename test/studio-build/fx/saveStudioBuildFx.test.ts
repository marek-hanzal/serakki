import { createHash } from "node:crypto";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createBrowserStudioBuildRepositoryFx } from "~/studio-build/fx/createBrowserStudioBuildRepositoryFx";
import { buildAndSaveStudioProjectFx } from "~/studio-build/fx/buildAndSaveStudioProjectFx";
import { saveStudioBuildFx } from "~/studio-build/fx/saveStudioBuildFx";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { createDirectoryHarnessFn } from "~test/browser/fx/saveDirectoryFx.test/createDirectoryHarnessFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

it("saves opaque cloud plans and known native builds as the same hashed game in one media pass", async () => {
	const source = structuredClone(studioTestConfig);
	source.items.water.production = {
		lines: [
			{
				uid: "set-time",
				title: "Set time",
				input: [],
				runtimeMs: 0,
				ui: "default",
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "time",
											time: 60,
										},
									],
								},
							],
						},
					],
				},
			},
		],
	};
	const project: ProjectPayloadSchema.Type = {
		projectId: "studio-test",
		title: "Studio test",
		revision: 3,
		version: {
			major: 2,
			minor: 1,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		config: prepareGameConfigFn(source),
		resources: [
			{
				uid: "hero",
				type: "image",
				title: "Hero",
				size: 9,
				version: "hero-source",
				pack: {
					size: 2,
					version: "hero-pack",
				},
			},
			{
				uid: "item-water",
				type: "artwork",
				title: "Water",
				size: 9,
				version: "water-source",
				pack: {
					size: 3,
					version: "water-pack",
				},
			},
			{
				uid: "click",
				type: "sfx",
				title: "Click",
				size: 2,
				version: "sfx-source",
			},
		],
	};
	let current = project;
	const repository = {
		...UnusedStudioProjectRepository,
		readProjectFx: () => Effect.succeed(current),
		awaitIdleFx: Effect.void,
		saveBuildVersionFx: ({
			version,
		}: {
			readonly version: ProjectPayloadSchema.Type["version"];
		}) => Effect.succeed(version),
		createProjectFx: () => Effect.die("Unexpected create"),
		deleteItemFx: () => Effect.die("Unexpected delete"),
		listProjectsFx: Effect.die("Unexpected list"),
		replaceConfigFx: () => Effect.die("Unexpected replace"),
		replaceResourceFx: () => Effect.die("Unexpected replace"),
		upsertItemFx: () => Effect.die("Unexpected upsert"),
	} satisfies createBrowserStudioBuildRepositoryFx.Props["repository"];
	const bodies = new Map<string, Uint8Array>();
	bodies.set("hero-source", new Uint8Array(9).fill(9));
	bodies.set("water-source", new Uint8Array(9).fill(8));
	bodies.set("hero-pack", Uint8Array.of(1, 2));
	bodies.set("water-pack", Uint8Array.of(3, 4, 5));
	bodies.set("sfx-source", Uint8Array.of(6, 7));
	const readUrlFn = vi.fn((identity: ProjectResourceUrls.Identity) => ({
		key: identity.resourceUid,
		etag: `"${identity.version}"`,
		useFx: <A, E, R>(consumeFx: (url: string) => Effect.Effect<A, E, R>) =>
			consumeFx(`https://private.invalid/${identity.version}?token=signed-token`),
	}));
	const fetchFn = vi.fn<typeof fetch>(async (input) => {
		const body = bodies.get(new URL(String(input)).pathname.slice(1));
		if (body === undefined) throw new Error("Unexpected media request");
		return new Response(Uint8Array.from(body));
	});
	const builds = await Effect.runPromise(
		createBrowserStudioBuildRepositoryFx({
			repository,
		}),
	);
	const saveVersionFn = vi.spyOn(builds, "saveBuildVersionFx");
	const buildFn = vi.spyOn(builds, "buildProjectFx");
	const artifact = await Effect.runPromise(
		builds.buildProjectFx({
			projectId: project.projectId,
		}),
	);
	const saveFn = (
		selected: StudioProjectBuildSchema.Type,
		directory: FileSystemDirectoryHandle,
	) =>
		Effect.runPromise(
			saveStudioBuildFx({
				artifact: selected,
				directory,
				signal: new AbortController().signal,
				isCurrentFn: () => true,
				onProgressFn: () => {},
				fetchFn,
			}).pipe(
				Effect.provideService(ProjectRepository, repository),
				Effect.provideService(ProjectResourceUrls, {
					openSessionFx: Effect.succeed({
						readUrlFn,
					}),
				}),
			),
		);

	const cloud = createDirectoryHarnessFn();
	buildFn.mockClear();
	await Effect.runPromise(
		buildAndSaveStudioProjectFx({
			projectId: project.projectId,
			directory: cloud.directory,
			signal: new AbortController().signal,
			isCurrentFn: () => true,
			onProgressFn: () => {},
			fetchFn,
		}).pipe(
			Effect.provideService(StudioBuildRepository, builds),
			Effect.provideService(ProjectRepository, repository),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: Effect.succeed({
					readUrlFn,
				}),
			}),
		),
	);
	expect(buildFn).toHaveBeenCalledExactlyOnceWith({
		projectId: project.projectId,
	});
	expect(saveVersionFn).not.toHaveBeenCalled();
	const manifest = cloud.files.get("pack.json");
	if (manifest === undefined) throw new Error("Missing saved game");
	const serialized = new TextDecoder().decode(manifest);
	const pack = GamePackSchema.parse(JSON.parse(serialized));
	expect(serialized).toBe(
		JSON.stringify({
			...pack,
			config: normalizeGameConfigFn(pack.config),
		}),
	);
	expect(pack.config.items.water.production?.lines[0].outcome?.type).toBe("sequence");
	expect(project.config.itemById.get("water")?.production?.lines[0].outcome?.type).toBe(
		"roll-set",
	);
	const expectedBodies = new Map([
		[
			"hero.avif",
			"hero-pack",
		],
		[
			"item-water.avif",
			"water-pack",
		],
		[
			"click.ogg",
			"sfx-source",
		],
	]);
	expect(
		[
			...cloud.files.keys(),
		].sort(),
	).toEqual(
		[
			...expectedBodies.keys(),
			"pack.json",
		].sort(),
	);
	for (const [file, version] of expectedBodies)
		expect(cloud.files.get(file)).toEqual(bodies.get(version));
	for (const resource of pack.resources) {
		const selected = artifact.resources.find(({ uid }) => uid === resource.uid);
		const body = selected === undefined ? undefined : bodies.get(selected.version);
		if (body === undefined) throw new Error("Missing selected media");
		expect(resource.version).toBe(createHash("sha256").update(body).digest("hex"));
		expect(resource.size).toBe(body.byteLength);
	}
	expect(readUrlFn.mock.calls.map(([identity]) => identity)).toEqual([
		{
			projectId: project.projectId,
			resourceUid: "hero",
			version: "hero-pack",
			body: "pack",
			download: true,
		},
		{
			projectId: project.projectId,
			resourceUid: "item-water",
			version: "water-pack",
			body: "pack",
			download: true,
		},
		{
			projectId: project.projectId,
			resourceUid: "click",
			version: "sfx-source",
			download: true,
		},
	]);
	expect(fetchFn).toHaveBeenCalledTimes(3);
	for (const [index, [input, options]] of fetchFn.mock.calls.entries()) {
		const version = artifact.resources[index]?.version;
		expect(String(input)).toBe(`https://private.invalid/${version}?token=signed-token`);
		expect(options).toMatchObject({
			credentials: "same-origin",
			headers: {
				"If-Match": `"${version}"`,
			},
		});
	}
	expect(cloud.events.at(-1)).toBe("close pack.json");

	const contentHash = createHash("sha256").update(manifest).digest("hex");
	const nativeArtifact: StudioProjectBuildSchema.Type = {
		...artifact,
		contentHash,
		resources: artifact.resources.map((resource) => {
			const hash = pack.resources.find(({ uid }) => uid === resource.uid)?.version;
			if (hash === undefined) throw new Error("Missing native media hash");
			return {
				...resource,
				hash,
			};
		}),
	};
	fetchFn.mockClear();
	readUrlFn.mockClear();
	const native = createDirectoryHarnessFn();
	await saveFn(nativeArtifact, native.directory);
	expect(native.files).toEqual(cloud.files);
	expect(fetchFn).toHaveBeenCalledTimes(3);
	expect(native.events.at(-1)).toBe("close pack.json");

	const rejected = createDirectoryHarnessFn();
	const wrongHash = `${contentHash[0] === "0" ? "1" : "0"}${contentHash.slice(1)}`;
	await expect(
		saveFn(
			{
				...nativeArtifact,
				contentHash: wrongHash,
			},
			rejected.directory,
		),
	).rejects.toThrow("differs from the selected build");
	expect(rejected.files.has("pack.json")).toBe(false);
	expect(rejected.events).not.toContain("close pack.json");
	expect([
		...rejected.children.values(),
	]).toEqual([
		rejected.previous,
	]);
	expect(rejected.removals).toHaveBeenCalledExactlyOnceWith(
		expect.stringContaining("studio-test-game-"),
		{
			recursive: true,
		},
	);
	const changedSource = structuredClone(source);
	changedSource.items.water.title = "Changed after Build";
	current = {
		...project,
		config: prepareGameConfigFn(changedSource),
	};
	const stale = createDirectoryHarnessFn();
	fetchFn.mockClear();
	await expect(saveFn(nativeArtifact, stale.directory)).rejects.toThrow("The project changed");
	expect(fetchFn).not.toHaveBeenCalled();
	expect(stale.files.has("pack.json")).toBe(false);
});
