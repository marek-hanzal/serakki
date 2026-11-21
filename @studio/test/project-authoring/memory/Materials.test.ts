// long-file: 260 lines; three prepareProjectMaterialsFx scenarios on the memory repository: texture publication and reuse, cancelled bake, and UID collision share one Studio payload.
import { Deferred, Effect, Fiber } from "effect";
import { expect, it } from "vitest";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { prepareProjectMaterialsFx } from "~studio/project-authoring/fx/prepareProjectMaterialsFx";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";

it("publishes flat prepared textures with placement data and reuses them for uniform edits", async () => {
	const entered = Deferred.makeUnsafe<void>(),
		gate = Deferred.makeUnsafe<void>();
	let held = false,
		fail = false;
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
			prepareMaterialsFx: (props) =>
				Effect.gen(function* () {
					if (held) {
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(gate);
					}
					if (fail) return yield* Effect.fail(new Error("Rejected bake"));
					return yield* withNodeImageProcessingFx(prepareProjectMaterialsFx(props));
				}),
		}),
	);
	const initial = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	expect(initial.config.materials[0]?.baked).toBeUndefined();
	const config = serializeGameConfigFn(initial.config);
	const material = config.materials[0]!;
	const changed = {
		...config,
		materials: [
			{
				...material,
				emissive: {
					color: "#FFD080",
					intensity: 2,
					bloom: {
						radius: 0.2,
						intensity: 1,
					},
				},
			},
		],
	};
	const beforePending = repository.readResourcesFn();
	held = true;
	const pending = Effect.runFork(
		repository.replaceConfigFx({
			projectId: initial.projectId,
			expectedRevision: initial.revision,
			config: changed,
		}),
	);
	await Effect.runPromise(Deferred.await(entered));
	expect(repository.readResourcesFn()).toEqual(beforePending);
	Effect.runSync(Deferred.succeed(gate, undefined));
	const committed = await Effect.runPromise(Fiber.join(pending));
	held = false;
	const prepared = (await Effect.runPromise(repository.readProjectFx(initial.projectId)))!;
	const uid = readMaterialBakeResourceUidFn(prepared.config.materials[0]!, "bloom");
	expect(uid).toBeGreaterThan(0);
	expect(uid).not.toBe(material.uid);
	const body = repository.readResourcesFn().find((source) => source.identity.resourceUid === uid);
	expect(body?.identity.version).toBeDefined();
	expect(prepared.config.materials[0]?.baked?.bloom).toBeDefined();
	expect(ProjectCommitPayloadSchema.parse(serializeProjectFn(committed)).resources).toEqual(
		prepared.resources,
	);
	const canonical = JSON.stringify(serializeGameConfigFn(prepared.config));
	const current = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: prepared.projectId,
			expectedRevision: prepared.revision,
			item: requireConfigItem(prepared.config, U.water),
		}),
	);
	expect(JSON.stringify(serializeGameConfigFn(current.config))).toBe(canonical);
	const restored = ProjectCommitPayloadSchema.parse(serializeProjectFn(current));
	expect(JSON.stringify(serializeGameConfigFn(restored.config))).toBe(canonical);
	const tinted = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: current.projectId,
			expectedRevision: current.revision,
			config: {
				...serializeGameConfigFn(current.config),
				materials: current.config.materials.map((value) => ({
					...value,
					emissive: {
						...value.emissive!,
						intensity: 8,
						color: "#00FFFF",
					},
				})),
			},
		}),
	);
	expect(
		repository.readResourcesFn().find((source) => source.identity.resourceUid === uid)?.identity
			.version,
	).toBe(body?.identity.version);
	fail = true;
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: current.projectId,
				expectedRevision: tinted.revision,
				config: changed,
			}),
		),
	).rejects.toThrow("Material preparation failed");
	expect((await Effect.runPromise(repository.readProjectFx(current.projectId)))?.revision).toBe(
		tinted.revision,
	);
	fail = false;
	await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: current.projectId,
			expectedRevision: tinted.revision,
			config: {
				...serializeGameConfigFn(current.config),
				items: {},
				spaces: serializeGameConfigFn(current.config).spaces.map((space) => ({
					...space,
					board: [],
				})),
				materials: [],
			},
		}),
	);
	expect(repository.readResourcesFn().some((source) => source.identity.resourceUid === uid)).toBe(
		false,
	);
});

it("cancels an unaccepted pending bake without publishing a half-saved Material", async () => {
	const entered = Deferred.makeUnsafe<void>();
	let held = false;
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
			prepareMaterialsFx: (props) =>
				held
					? Deferred.succeed(entered, undefined).pipe(Effect.andThen(Effect.never))
					: withNodeImageProcessingFx(prepareProjectMaterialsFx(props)),
		}),
	);
	const initial = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	const before = repository.readResourcesFn();
	held = true;
	const pending = Effect.runFork(
		repository.replaceConfigFx({
			projectId: initial.projectId,
			expectedRevision: initial.revision,
			config: serializeGameConfigFn(initial.config),
		}),
	);
	await Effect.runPromise(Deferred.await(entered));
	await Effect.runPromise(Fiber.interrupt(pending));
	expect(repository.readResourcesFn()).toEqual(before);
	expect((await Effect.runPromise(repository.readProjectFx(initial.projectId)))?.revision).toBe(
		initial.revision,
	);
});

it("keeps an authored resource when a retained numeric texture binding collides with its UID", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
			prepareMaterialsFx: (props) =>
				withNodeImageProcessingFx(prepareProjectMaterialsFx(props)),
		}),
	);
	const config = {
		...studioTestPayload.config,
		items: {},
		spaces: studioTestPayload.config.spaces.map((space) => ({
			...space,
			board: [],
		})),
		materials: [],
	};
	const initial = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: [
				...studioTestPayload.resources,
				{
					...studioTestPayload.resources[1]!,
					uid: 7001,
				},
			],
		}),
	);
	const before = repository.readResourcesFn();
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: initial.projectId,
				expectedRevision: initial.revision,
				config: {
					...studioTestPayload.config,
					materials: studioTestPayload.config.materials.map((material) => ({
						...material,
						baked: {
							resources: {
								mask: 7001,
							},
							alphaBounds: {
								left: 0,
								top: 0,
								right: 1,
								bottom: 1,
							},
							mask: {
								width: 1,
								height: 1,
								padding: 0,
							},
						},
					})),
				},
			}),
		),
	).rejects.toThrow("Material preparation failed");
	expect(await Effect.runPromise(repository.readProjectFx(initial.projectId))).toEqual(initial);
	expect(repository.readResourcesFn()).toEqual(before);
});
