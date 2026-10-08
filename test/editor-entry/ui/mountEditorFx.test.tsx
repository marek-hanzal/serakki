// @vitest-environment jsdom

import { createMemoryHistory } from "@tanstack/react-router";
import { Cause, Deferred, Effect, Exit, Layer, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { EditorLayer } from "~/authoring-session/layer/EditorLayer";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { mountEditorFx } from "~/editor-entry/ui/mountEditorFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import type { Project } from "~/project-authoring/type/Project";

const boardRelease = vi.hoisted(
	(): {
		cause?: Cause.Cause<unknown>;
	} => ({}),
);
vi.mock("~/editor-board/fx/createEditorBoardGameResourceFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/editor-board/fx/createEditorBoardGameResourceFx")>();
	return {
		createEditorBoardGameResourceFx: () =>
			original.createEditorBoardGameResourceFx().pipe(
				Effect.map((owner) => ({
					...owner,
					releaseCurrentFx: Effect.suspend(() =>
						boardRelease.cause === undefined
							? owner.releaseCurrentFx
							: Effect.failCause(boardRelease.cause),
					),
				})),
			),
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeEach(() =>
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	),
);
const project: Project = {
	projectId: "independent project",
	title: "Standalone authoring",
	revision: 1,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
};
const enteredSlow = Effect.runSync(Deferred.make<void>());
const releaseSlow = Effect.runSync(Deferred.make<void>());
const readProjectFn = vi.fn((projectId: string) =>
	projectId === "slow"
		? Effect.gen(function* () {
				yield* Deferred.succeed(enteredSlow, undefined);
				yield* Deferred.await(releaseSlow);
				return {
					...project,
					projectId,
				};
			})
		: Effect.succeed(projectId === project.projectId ? project : null),
);
let translator: bootstrapTranslationFx.Result["translator"];
const scopes: Scope.Closeable[] = [];

beforeAll(async () => {
	Reflect.deleteProperty(window, "serakki");
	await Effect.runPromise(
		RendererRuntime.installFx(
			EditorLayer.pipe(
				Layer.provideMerge(
					Layer.mergeAll(
						Layer.succeed(ApplicationDiagnostics, {
							writeApplicationLogFx: () => Effect.void,
							writeDiagnosticRecordFx: () => Effect.void,
							openDirectoryFx: Effect.die("Unexpected directory"),
							exportFx: Effect.die("Unexpected export"),
						}),
						Layer.succeed(ProjectResourceUrls, {
							openSessionFx: Effect.succeed({
								readUrlFn: ({ resourceUid }: ProjectResourceUrls.Identity) =>
									`memory:${resourceUid}`,
							}),
						}),
						Layer.succeed(ProjectRepository, {
							...UnavailableEditorProjectRepository,
							readProjectFx: readProjectFn,
							listNotesFx: () => Effect.succeed([]),
							awaitIdleFx: Effect.void,
						}),
					),
				),
			),
		),
	);
	translator = (
		await Effect.runPromise(
			bootstrapTranslationFx({
				readPreferredLanguagesFn: async () => [
					"en",
				],
			}),
		)
	).translator;
});
afterEach(async () => {
	await act(async () => {
		for (const scope of scopes.splice(0))
			await Effect.runPromise(Scope.close(scope, Exit.void));
	});
	document.body.replaceChildren();
});
afterAll(async () => {
	await RendererRuntime.dispose();
	RendererAtomRegistry.dispose();
});

const mountFn = async (path: string) => {
	const element = document.createElement("div");
	document.body.append(element);
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const leaveFn = vi.fn(async () => undefined);
	let router: Effect.Success<ReturnType<typeof mountEditorFx>> | undefined;
	await act(async () => {
		router = await Effect.runPromise(
			mountEditorFx({
				element,
				history: createMemoryHistory({
					initialEntries: [
						path,
					],
				}),
				navigation: {
					leaveFn,
				},
				translator,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
	});
	if (router === undefined) throw new Error("Editor did not mount.");
	return {
		router,
		scope,
		leaveFn,
	};
};

it("cold mounts the real Item form through exact route identity before any desktop route initialization, using the selected host over a decoy caller registry", async () => {
	const element = document.createElement("div");
	document.body.append(element);
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const decoy = AtomRegistry.make();
	try {
		await act(async () => {
			const router = await Effect.runPromise(
				mountEditorFx({
					element,
					history: createMemoryHistory({
						initialEntries: [
							"/editor/independent%20project/editor/items/water/form/identity?query=water",
						],
					}),
					navigation: {
						leaveFn: async () => undefined,
					},
					translator,
				}).pipe(
					Effect.provideService(Scope.Scope, scope),
					Effect.provideService(AtomRegistry.AtomRegistry, decoy),
				),
			);
			await router.load();
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="EditorShell"]')).not.toBeNull(),
		);
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="EditorItemForm"]')).not.toBeNull(),
		);
		expect(readProjectFn).toHaveBeenCalledWith("independent project");
		expect(Reflect.get(window, "serakki")).toBeUndefined();
	} finally {
		decoy.dispose();
	}
});

it("cancels a pending successor load and joins the active Board before retiring the mounted entry", async () => {
	const { router, scope } = await mountFn("/editor/independent%20project/editor/items/list");
	await act(async () => {
		await router.load();
	});
	const owner = RendererRuntime.runSync(EditorBoardGameResource);
	await vi.waitFor(async () =>
		expect(await RendererRuntime.runPromise(SubscriptionRef.get(owner.state))).toMatchObject({
			type: "ready",
			resource: {
				game: {
					projectId: project.projectId,
				},
			},
		}),
	);
	let pending: Promise<void> | undefined;
	await act(async () => {
		pending = router.navigate({
			to: "/editor/$projectId/editor/items/list",
			params: {
				projectId: "slow",
			},
		});
		await Effect.runPromise(Deferred.await(enteredSlow));
	});
	await act(async () => {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	});
	await Effect.runPromise(Deferred.succeed(releaseSlow, undefined));
	await pending;
	expect(await RendererRuntime.runPromise(SubscriptionRef.get(owner.state))).toMatchObject({
		type: "idle",
	});
	await expect(
		router.options.context.rendererRuntime.runPromise(
			Effect.uninterruptible(owner.syncFx(project)),
		),
	).rejects.toThrow("closed");
	expect(await RendererRuntime.runPromise(SubscriptionRef.get(owner.state))).toMatchObject({
		type: "idle",
	});
});

it("retains the entire Board release Cause at the mounted Editor Scope boundary", async () => {
	const { router, scope } = await mountFn("/editor/independent%20project/editor/items/list");
	await act(async () => {
		await router.load();
	});
	const owner = RendererRuntime.runSync(EditorBoardGameResource);
	const cause = Cause.combine(
		Cause.fail(new Error("Route disposal rejected")),
		Cause.die(new Error("Route disposal defect")),
	);
	boardRelease.cause = cause;
	try {
		const exit = await act(async () => Effect.runPromiseExit(Scope.close(scope, Exit.void)));
		if (Exit.isSuccess(exit)) throw new Error("Expected route finalizer defect.");
		const payload = exit.cause.reasons.find(Cause.isDieReason)?.defect;
		if (!Cause.isCause(payload)) throw new Error("Expected entire Cause as defect payload.");
		expect(payload.reasons.map((reason) => reason.toJSON())).toEqual(
			cause.reasons.map((reason) => reason.toJSON()),
		);
		expect(payload.reasons.find(Cause.isFailReason)?.error).toBe(
			cause.reasons.find(Cause.isFailReason)?.error,
		);
		expect(payload.reasons.find(Cause.isDieReason)?.defect).toBe(
			cause.reasons.find(Cause.isDieReason)?.defect,
		);
	} finally {
		delete boardRelease.cause;
		await RendererRuntime.runPromise(owner.releaseCurrentFx);
	}
});

it("keeps actual Editor navigation isolated after the desktop router initializes the shared file routes", async () => {
	const { createSerakkiRouterFx } = await import("~/createSerakkiRouterFx");
	const desktop = Effect.runSync(
		createSerakkiRouterFx({
			rendererRuntime: RendererRuntime,
		}),
	);
	const nativeEditor = desktop.routesById["/editor"];
	const desktopProject = desktop.routesById["/editor/$projectId"];
	const nativeParent = desktopProject.options.getParentRoute?.();
	const { router } = await mountFn(
		"/editor/independent%20project/editor/items/water/form/identity",
	);
	await act(async () => {
		await router.load();
	});
	await vi.waitFor(() =>
		expect(document.querySelector('[data-ui="EditorItemForm"]')).not.toBeNull(),
	);
	await act(async () => {
		await router.navigate({
			to: "/editor/$projectId/images",
			params: {
				projectId: project.projectId,
			},
		});
	});
	expect(router.state.location.pathname).toBe("/editor/independent project/images");
	expect(router.state.matches.map((match) => match.routeId)).toContain(
		"/editor/$projectId/images/",
	);
	expect(desktopProject.options.getParentRoute?.()).toBe(nativeParent);
	expect(nativeParent).toBe(nativeEditor);
	expect(desktop.matchRoutes("/game/package/board").map((match) => match.routeId)).toContain(
		"/game/$packageId/_scene/board",
	);
	expect(router.routesById["/editor/$projectId"]).not.toBe(desktopProject);
});

it("returns a failed project load through the selected host instead of a Launcher route", async () => {
	const { router, leaveFn } = await mountFn("/editor/missing/editor/items/list");
	await act(async () => {
		await router.load();
	});
	await vi.waitFor(() =>
		expect(document.querySelector('[data-ui="EditorProjectErrorPage"]')).not.toBeNull(),
	);
	const back = document.querySelector<HTMLButtonElement>(
		'[data-ui="EditorProjectErrorPage"] button',
	);
	if (back === null) throw new Error("Project recovery is missing.");
	await act(async () => {
		back.click();
	});
	expect(leaveFn).toHaveBeenCalledExactlyOnceWith("back");
	expect(router.state.location.pathname).toBe("/editor/missing/editor/items/list");
});

it("settles an already admitted React render acknowledgement when its Editor view is retired", async () => {
	const { router, scope } = await mountFn(
		"/editor/independent%20project/editor/items/water/form/identity",
	);
	await act(async () => {
		await router.load();
	});
	let acknowledgementResult: boolean | undefined;
	await act(async () => {
		const acknowledgement = router.startTransition(
			() => undefined,
			router.stores.matches.get(),
		);
		void acknowledgement.then((rendered) => {
			acknowledgementResult = rendered;
		});
		expect(router._rendered?.[1]).toBeTypeOf("function");
		await Effect.runPromise(Scope.close(scope, Exit.void));
	});
	expect(acknowledgementResult).toBe(false);
	expect(router._rendered).toHaveLength(0);
});
