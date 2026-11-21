import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { createHash } from "node:crypto";
import { optimizeGameConfigFn } from "~studio/game-config/fn/optimizeGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { Effect } from "effect";
import { expect, it, onTestFinished, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { saveStudioBuildFx } from "~studio/studio-build/fx/saveStudioBuildFx";
import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import { createDirectoryHarnessFn } from "~test/browser/fx/saveDirectoryFx.test/createDirectoryHarnessFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

it("writes the exact native build and selected media in one pass", async () => {
	const source = structuredClone(studioTestConfig);
	source.items[U.water].production = {
		lines: [
			{
				uid: 9002,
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
				uid: U.hero,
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
				uid: U.waterArtwork,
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
				uid: 9001,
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
		createProjectFx: () => Effect.die("Unexpected create"),
		deleteItemFx: () => Effect.die("Unexpected delete"),
		listProjectsFx: Effect.die("Unexpected list"),
		replaceConfigFx: () => Effect.die("Unexpected replace"),
		replaceResourceFx: () => Effect.die("Unexpected replace"),
		upsertItemFx: () => Effect.die("Unexpected upsert"),
	};
	const bodies = new Map<string, Uint8Array>();
	bodies.set("hero-source", new Uint8Array(9).fill(9));
	bodies.set("water-source", new Uint8Array(9).fill(8));
	bodies.set("hero-pack", Uint8Array.of(1, 2));
	bodies.set("water-pack", Uint8Array.of(3, 4, 5));
	bodies.set("sfx-source", Uint8Array.of(6, 7));
	const readUrlFn = vi.fn(
		(identity: ProjectResourceUrls.Identity) => `https://local.test/${identity.version}`,
	);
	const fetchFn = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const body = bodies.get(new URL(String(input)).pathname.slice(1));
		if (body === undefined) throw new Error("Unexpected media request");
		return new Response(Uint8Array.from(body));
	});
	onTestFinished(() => {
		fetchFn.mockRestore();
	});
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
			}).pipe(
				Effect.provideService(ProjectRepository, repository),
				Effect.provideService(ProjectResourceUrls, {
					openSessionFx: () =>
						Effect.succeed({
							readUrlFn,
						}),
				}),
			),
		);

	const expectedBodies = new Map([
		[
			`${U.hero}.avif`,
			"hero-pack",
		],
		[
			`${U.waterArtwork}.avif`,
			"water-pack",
		],
		[
			"9001.ogg",
			"sfx-source",
		],
	]);
	const { $schema: _schema, ...config } = optimizeGameConfigFn(
		serializeGameConfigFn(project.config),
	);
	const pack = {
		projectId: project.projectId,
		version: "2.1",
		serakki: SerakkiAppVersion,
		projectRevision: project.revision,
		config: normalizeGameConfigFn(compileGameConfigFn(config)),
	};
	const resources = project.resources.map(({ uid, title, type, version, size, pack }) => {
		const selected = pack ?? {
			version,
			size,
		};
		const body = bodies.get(selected.version);
		if (body === undefined) throw new Error("Missing selected media");
		return {
			uid,
			type,
			title,
			...selected,
			hash: createHash("sha256").update(body).digest("hex"),
		};
	});
	const manifest = JSON.stringify({
		...pack,
		resources: resources.map(({ uid, type, title, size, hash }) => ({
			uid,
			type,
			title,
			size,
			version: hash,
		})),
	});
	const contentHash = createHash("sha256").update(manifest).digest("hex");
	const nativeArtifact: StudioProjectBuildSchema.Type = {
		projectId: project.projectId,
		revision: project.revision,
		version: "2.1",
		size: 0,
		diagnostics: [],
		contentHash,
		pack,
		resources,
	};
	const native = createDirectoryHarnessFn();
	await saveFn(nativeArtifact, native.directory);
	expect(new TextDecoder().decode(native.files.get("pack.json"))).toBe(manifest);
	for (const [file, version] of expectedBodies)
		expect(native.files.get(file)).toEqual(bodies.get(version));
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
	changedSource.items[U.water].title = "Changed after Build";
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
