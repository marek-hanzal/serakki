import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
import { Cause, Context, Effect, Exit, Option, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, it, vi } from "vitest";

import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { createProjectResourceUrlStoreFx } from "~studio/authoring-session/fx/createProjectResourceUrlStoreFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { projectCommitFn } from "~studio/project-authoring/fn/projectCommitFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
const Uids = {
	overlay: 6015,
	missing: 6016,
};

const projectFn = (version: string): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: "Project",
	revision: 1,
	createdAtMs: 1,
	updatedAtMs: 1,
	version: {
		major: 1,
		minor: 0,
	},
	config: prepareGameConfigFn(studioTestConfig),
	resources: [
		{
			uid: StudioTestUids.hero,
			title: "hero",
		},
		{
			uid: Uids.overlay,
			title: "overlay",
		},
	].map(({ uid, title }) => ({
		uid,
		title,
		version,
		type: "image",
		size: 1,
	})),
});
const registry = AtomRegistry.make();
const ExecutionHost = Context.Service<object>("ResourceUrlStore.test.host");
const scopes: Scope.Closeable[] = [];
afterEach(async () => {
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
	registry.reset();
});
const mountFn = (
	store: createProjectResourceUrlStoreFx.Output,
	resourceUrls: ProjectResourceUrls,
	executionHost: object = {},
) => {
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	Effect.runSync(
		store.mountFx.pipe(
			Effect.provideService(ProjectResourceUrls, resourceUrls),
			Effect.provideService(Scope.Scope, scope),
			Effect.provideService(ExecutionHost, executionHost),
		),
	);
	return scope;
};
const urls: ProjectResourceUrls = {
	openSessionFx: () =>
		Effect.succeed({
			readUrlFn: ({ resourceUid, version }) => `${resourceUid}:${version}`,
		}),
};

it("publishes synchronously in each mount's Context and ignores retired unsubscribe receipts", async () => {
	const initialProject = projectFn("1");
	registry.set(StudioProjectAtom("project"), {
		project: initialProject,
	});
	const firstHost = {},
		currentHost = {};
	const observedHosts: Array<object | undefined> = [];
	const resourceUrls: ProjectResourceUrls = {
		openSessionFx: (projectId) =>
			Effect.gen(function* () {
				const context = yield* Effect.context<never>();
				observedHosts.push(
					Option.getOrUndefined(Context.getOption(context, ExecutionHost)),
				);
				return yield* urls.openSessionFx(projectId);
			}),
	};
	const store = Effect.runSync(
		createProjectResourceUrlStoreFx({
			registry,
			initialProject,
		}),
	);
	const oldReleaseFn = store.subscribeFn(StudioTestUids.hero, () => {});
	const firstScope = mountFn(store, resourceUrls, firstHost);
	expect(store.readFn(StudioTestUids.hero)).toBe(`${StudioTestUids.hero}:1`);
	expect(observedHosts[0]).toBe(firstHost);
	await Effect.runPromise(Scope.close(firstScope, Exit.void));
	const notifyFn = vi.fn();
	const releaseHeroFn = store.subscribeFn(StudioTestUids.hero, notifyFn);
	const releaseOverlayFn = store.subscribeFn(Uids.overlay, notifyFn);
	mountFn(store, resourceUrls, currentHost);
	oldReleaseFn();
	notifyFn.mockClear();
	registry.set(StudioProjectAtom("project"), {
		commit: projectCommitFn(
			{
				...projectFn("2"),
				revision: 2,
				updatedAtMs: 2,
			},
			1,
		),
	});
	expect(store.readFn(StudioTestUids.hero)).toBe(`${StudioTestUids.hero}:2`);
	expect(store.readFn(Uids.overlay)).toBe(`${Uids.overlay}:2`);
	expect(notifyFn).toHaveBeenCalledTimes(1);
	expect(observedHosts).toHaveLength(3);
	expect(observedHosts[1]).toBe(currentHost);
	expect(observedHosts[2]).toBe(currentHost);
	releaseHeroFn();
	expect(store.readFn(Uids.overlay)).toBe(`${Uids.overlay}:2`);
	releaseOverlayFn();
});

it("retains the original fatal Cause for consumer reads instead of throwing from canonical publication", async () => {
	const initialProject = projectFn("1");
	const cause = Cause.combine(Cause.die(new Error("admission failed")), Cause.interrupt());
	const resourceUrls: ProjectResourceUrls = {
		openSessionFx: () => Effect.failCause(cause),
	};
	const store = Effect.runSync(
		createProjectResourceUrlStoreFx({
			registry,
			initialProject,
		}),
	);
	mountFn(store, resourceUrls);
	const notifyFn = vi.fn();
	const releaseFn = store.subscribeFn(Uids.missing, notifyFn);
	expect(() =>
		registry.set(StudioProjectAtom("project"), {
			project: {
				...initialProject,
				resources: [
					{
						uid: Uids.missing,
						title: "Missing",
						version: "2",
						type: "image",
						size: 1,
					},
				],
			},
		}),
	).not.toThrow();
	expect(notifyFn).toHaveBeenCalledTimes(1);
	let observed: unknown;
	try {
		store.readFn(Uids.missing);
	} catch (failure) {
		observed = failure;
	}
	expect(observed).toBe(cause);
	releaseFn();
});
