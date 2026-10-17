import { Cause, Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, it, vi } from "vitest";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { createProjectResourceUrlStoreFx } from "~/authoring-session/fx/createProjectResourceUrlStoreFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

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
	config: prepareGameConfigFn(editorTestConfig),
	resources: [
		"hero",
		"overlay",
	].map((uid) => ({
		uid,
		title: uid,
		version,
		type: "image",
		size: 1,
	})),
});
const registry = AtomRegistry.make();
const scopes: Scope.Closeable[] = [];
afterEach(async () => {
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
	registry.reset();
});
const mountFn = (
	store: createProjectResourceUrlStoreFx.Output,
	resourceUrls: ProjectResourceUrls,
) => {
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	Effect.runSync(
		store.mountFx.pipe(
			Effect.provideService(ProjectResourceUrls, resourceUrls),
			Effect.provideService(Scope.Scope, scope),
		),
	);
	return scope;
};
const urls: ProjectResourceUrls = {
	openSessionFx: Effect.succeed({
		readUrlFn: ({ resourceUid, version }) => `${resourceUid}:${version}`,
	}),
};

it("publishes requested URL changes synchronously once per listener and ignores retired unsubscribe receipts", async () => {
	const initialProject = projectFn("1");
	const store = Effect.runSync(
		createProjectResourceUrlStoreFx({
			registry,
			initialProject,
		}),
	);
	const oldReleaseFn = store.subscribeFn("hero", () => {});
	const firstScope = mountFn(store, urls);
	expect(store.readFn("hero")).toBe("hero:1");
	await Effect.runPromise(Scope.close(firstScope, Exit.void));
	const notifyFn = vi.fn();
	const releaseHeroFn = store.subscribeFn("hero", notifyFn);
	const releaseOverlayFn = store.subscribeFn("overlay", notifyFn);
	mountFn(store, urls);
	oldReleaseFn();
	notifyFn.mockClear();
	registry.set(EditorProjectAtom("project"), {
		project: projectFn("2"),
	});
	expect(store.readFn("hero")).toBe("hero:2");
	expect(store.readFn("overlay")).toBe("overlay:2");
	expect(notifyFn).toHaveBeenCalledTimes(1);
	releaseHeroFn();
	expect(store.readFn("overlay")).toBe("overlay:2");
	releaseOverlayFn();
});

it("retains the original fatal Cause for consumer reads instead of throwing from canonical publication", async () => {
	const initialProject = projectFn("1");
	const cause = Cause.combine(Cause.die(new Error("admission failed")), Cause.interrupt());
	const resourceUrls: ProjectResourceUrls = {
		openSessionFx: Effect.failCause(cause),
	};
	const store = Effect.runSync(
		createProjectResourceUrlStoreFx({
			registry,
			initialProject,
		}),
	);
	mountFn(store, resourceUrls);
	const notifyFn = vi.fn();
	const releaseFn = store.subscribeFn("missing", notifyFn);
	expect(() =>
		registry.set(EditorProjectAtom("project"), {
			project: {
				...initialProject,
				resources: [
					{
						uid: "missing",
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
		store.readFn("missing");
	} catch (failure) {
		observed = failure;
	}
	expect(observed).toBe(cause);
	expect(() => store.readSnapshotFn()).toThrow(cause);
	releaseFn();
});
