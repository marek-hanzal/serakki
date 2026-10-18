import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Cause, Deferred, Effect, Exit, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

const source = {
	readFx: vi.fn<ProjectRepositoryService["readProjectFx"]>(),
};

const createProjectFn = (revision: number, major = 1): ProjectPayloadSchema.Type => ({
	projectId: "source-project",
	title: editorTestPayload.config.meta.title,
	version: {
		major,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
});

const registries: AtomRegistry.AtomRegistry[] = [];
beforeEach(() => source.readFx.mockReset());
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

const createFixtureFn = () => {
	const registry = AtomRegistry.make();
	registries.push(registry);
	const atom = EditorProjectAtom("source-project");
	registry.mount(atom);
	const publishFx = vi.fn<EditorBoardGameResource["publishFx"]>(() => Effect.void);
	const owner: EditorBoardGameResource = {
		manualMode: Effect.runSync(SubscriptionRef.make(false)),
		setModeFx: () => Effect.void,
		runCommandsFx: () => Effect.die("Unexpected Board commands."),
		registerSceneCaptureFn: () => () => undefined,
		state: Effect.runSync(
			SubscriptionRef.make<EditorBoardGameResource.State>({
				type: "idle",
			}),
		),
		resetFx: () => Effect.void,
		syncFx: () => Effect.void,
		publishFx,
		advanceNoopFx: () => Effect.void,
		releaseCurrentFx: Effect.void,
		shutdownFx: Effect.void,
	};
	return {
		registry,
		atom,
		publishFx,
		readFx: readEditorProjectSourceFx("source-project").pipe(
			Effect.provideService(ProjectRepository, {
				...UnusedEditorProjectRepository,
				awaitIdleFx: Effect.die("Unexpected project idle join."),
				createProjectFx: () => Effect.die("Unexpected project create."),
				listProjectsFx: Effect.die("Unexpected project list."),
				readProjectFx: source.readFx,
				replaceConfigFx: () => Effect.die("Unexpected config replacement."),
				replaceResourceFx: () => Effect.die("Unexpected resource replacement."),
				deleteItemFx: () => Effect.die("Unexpected item deletion."),
				upsertItemFx: () => Effect.die("Unexpected item write."),
			}),
			Effect.provideService(AtomRegistry.AtomRegistry, registry),
			Effect.provideService(EditorBoardGameResource, owner),
		),
	};
};

it("rereads a superseded higher-revision invalidation without publishing its stale metadata to Board", async () => {
	const fixture = createFixtureFn();
	const initial = createProjectFn(1);
	fixture.registry.set(fixture.atom, {
		project: initial,
	});
	const delayed = Effect.runSync(Deferred.make<ProjectPayloadSchema.Type>());
	const fresh = createProjectFn(2, 2);
	source.readFx
		.mockReturnValueOnce(Deferred.await(delayed))
		.mockReturnValueOnce(Effect.succeed(fresh));
	const reading = Effect.runPromise(fixture.readFx);
	await vi.waitFor(() => expect(source.readFx).toHaveBeenCalledOnce());
	fixture.registry.set(fixture.atom, {
		project: {
			...initial,
			version: fresh.version,
		},
	});
	await Effect.runPromise(Deferred.succeed(delayed, createProjectFn(2)));
	const accepted = await reading;
	expect(accepted).toBe(fresh);
	expect(fixture.registry.get(fixture.atom)).toBe(fresh);
	expect(source.readFx).toHaveBeenCalledTimes(2);
	expect(fixture.publishFx).toHaveBeenCalledExactlyOnceWith(fresh);
});

it("admits genuinely fresh metadata at the same authoring revision in either direction", async () => {
	const fixture = createFixtureFn();
	fixture.registry.set(fixture.atom, {
		project: createProjectFn(1),
	});
	for (const major of [
		2,
		1,
	]) {
		const fresh = createProjectFn(1, major);
		source.readFx.mockReturnValueOnce(Effect.succeed(fresh));
		expect(await Effect.runPromise(fixture.readFx)).toBe(fresh);
		expect(fixture.registry.get(fixture.atom)).toBe(fresh);
	}
	expect(source.readFx).toHaveBeenCalledTimes(2);
});

it("returns the accepted source with queued commit bridging to route and draft readers", async () => {
	const fixture = createFixtureFn();
	fixture.registry.set(fixture.atom, {
		project: createProjectFn(1),
	});
	const { resources: _resources, ...committed } = createProjectFn(3);
	fixture.registry.set(fixture.atom, {
		commit: {
			...committed,
			previousRevision: 2,
		},
	});
	source.readFx.mockReturnValueOnce(Effect.succeed(createProjectFn(2)));
	const accepted = await Effect.runPromise(fixture.readFx);
	expect(accepted.revision).toBe(3);
	expect(accepted).toBe(fixture.registry.get(fixture.atom));
	expect(fixture.publishFx).toHaveBeenCalledExactlyOnceWith(accepted);
});

it.each([
	1,
	3,
])(
	"rereads across a hard replacement to revision %s without replaying the old source",
	async (revision) => {
		const fixture = createFixtureFn();
		fixture.registry.set(fixture.atom, {
			project: createProjectFn(3),
		});

		const delayed = Effect.runSync(Deferred.make<ProjectPayloadSchema.Type>());
		const replacement = createProjectFn(revision, 2);
		source.readFx
			.mockReturnValueOnce(Deferred.await(delayed))
			.mockReturnValueOnce(Effect.succeed(replacement));
		const reading = Effect.runPromise(fixture.readFx);
		await vi.waitFor(() => expect(source.readFx).toHaveBeenCalledOnce());
		fixture.registry.set(fixture.atom, {
			replacement,
		});
		await Effect.runPromise(Deferred.succeed(delayed, createProjectFn(3)));
		expect(await reading).toBe(replacement);
		expect(fixture.registry.get(fixture.atom)).toBe(replacement);
		expect(fixture.publishFx).toHaveBeenCalledExactlyOnceWith(replacement);
		expect(source.readFx).toHaveBeenCalledTimes(2);
	},
);

it("settles the accepted project publication to Board even when its reader is interrupted", async () => {
	const fixture = createFixtureFn();
	const fresh = createProjectFn(2);
	const published = Effect.runSync(Deferred.make<void>());
	let settled = false;
	fixture.publishFx.mockImplementationOnce(() =>
		Deferred.await(published).pipe(
			Effect.tap(() =>
				Effect.sync(() => {
					settled = true;
				}),
			),
		),
	);
	source.readFx.mockReturnValueOnce(Effect.succeed(fresh));
	const abort = new AbortController();
	const reading = Effect.runPromiseExit(fixture.readFx, {
		signal: abort.signal,
	});
	await vi.waitFor(() => expect(fixture.publishFx).toHaveBeenCalledOnce());
	abort.abort();
	expect(fixture.registry.get(fixture.atom)).toBe(fresh);
	expect(settled).toBe(false);
	await Effect.runPromise(Deferred.succeed(published, undefined));
	const exit = await reading;
	expect(settled).toBe(true);
	expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
});
