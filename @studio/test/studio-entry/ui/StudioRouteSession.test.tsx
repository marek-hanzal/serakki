import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import {
	createBrowserHistory,
	RouterProvider,
	createMemoryHistory,
	type RouterHistory,
} from "@tanstack/react-router";
import { Cause, Deferred, Effect, Exit, Layer, Result, Scope, SubscriptionRef } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { RegistryContext } from "@effect/atom-react";

import { createStudioTestRouterFx } from "./StudioRouteSession.test/createStudioTestRouterFx";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { encodeRouteIdFn } from "~studio/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~studio/application-shell/fn/decodeRouteIdFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import {
	StudioTestUids as U,
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

// @vitest-environment jsdom

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const boardRelease = vi.hoisted(
	(): {
		cause?: Cause.Cause<unknown>;
	} => ({}),
);
// Route admission and teardown use a client capability; canonical gameplay has transport proofs.
vi.mock("~/game-worker/fx/createGameWorkerClientFx", () => ({
	createGameWorkerClientFx: () => Effect.succeed(createGameWorkerClientFixture().client),
}));
vi.mock("~studio/studio-board/fx/createStudioBoardGameResourceFx", async (importOriginal) => {
	const original =
		await importOriginal<
			typeof import("~studio/studio-board/fx/createStudioBoardGameResourceFx")
		>();
	return {
		createStudioBoardGameResourceFx: () =>
			original.createStudioBoardGameResourceFx().pipe(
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

// This domain lifecycle proof uses native routes; document head delivery has its own built smoke.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	HeadContent: () => null,
}));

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
const project: ProjectPayloadSchema.Type = {
	projectId: "independent project",
	title: "Standalone authoring",
	revision: 1,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
};
const browserProject = {
	...project,
	projectId: "~browser.v2 /?%# 🦄\ud800",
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
		: Effect.succeed(
				[
					project,
					browserProject,
				].find((entry) => entry.projectId === projectId) ?? null,
			),
);
const scopes: Scope.Closeable[] = [];

beforeAll(async () => {
	Reflect.deleteProperty(window, "serakkiStudio");
	await Effect.runPromise(
		RendererRuntime.installFx(
			Layer.mergeAll(
				Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
				StudioSessionLayer,
			).pipe(
				Layer.provideMerge(
					Layer.mergeAll(
						Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
						Layer.succeed(ApplicationDiagnostics, {
							writeApplicationLogFx: () => Effect.void,
							writeDiagnosticRecordFx: () => Effect.void,
						}),
						Layer.succeed(ProjectResourceUrls, {
							openSessionFx: () =>
								Effect.succeed({
									readUrlFn: ({ resourceUid }: ProjectResourceUrls.Identity) =>
										`memory:${resourceUid}`,
								}),
						}),
						Layer.succeed(ProjectRepository, {
							...UnavailableStudioProjectRepository,
							readProjectFx: readProjectFn,
							listNotesFx: () => Effect.succeed([]),
							awaitIdleFx: Effect.void,
						}),
					),
				),
			),
		),
	);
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

const mountStudioRouteSessionFx = Effect.fn("mountStudioRouteSessionFx")(function* ({
	history,
	navigation,
}: {
	readonly element: HTMLElement;
	readonly history: RouterHistory;
	readonly navigation: StudioHostNavigation;
}) {
	const router = yield* createStudioTestRouterFx({
		context: createTestRootContextFn({
			rendererRuntime: RendererRuntime,
		}),
		history,
		navigation,
	});
	const root = yield* Effect.acquireRelease(
		Effect.sync(() => createRoot(document)),
		(root) => Effect.sync(() => root.unmount()),
	);
	yield* Effect.sync(() =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<StudioEntryProvider value="/studio/$projectId">
					<RouterProvider router={router} />
				</StudioEntryProvider>
			</RegistryContext.Provider>,
		),
	);
	return router;
});

const mountFn = async (path: string | RouterHistory) => {
	const element = document.createElement("div");
	document.body.append(element);
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const leaveFn = vi.fn(async () => undefined);
	let router: Effect.Success<ReturnType<typeof mountStudioRouteSessionFx>> | undefined;
	await act(async () => {
		router = await Effect.runPromise(
			mountStudioRouteSessionFx({
				element,
				history:
					typeof path === "string"
						? createMemoryHistory({
								initialEntries: [
									path,
								],
							})
						: path,
				navigation: {
					leaveFn,
				},
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
	});
	if (router === undefined) throw new Error("Studio did not mount.");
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
				mountStudioRouteSessionFx({
					element,
					history: createMemoryHistory({
						initialEntries: [
							`/studio/independent%20project/items/${U.water}/form/identity?query=water`,
						],
					}),
					navigation: {
						leaveFn: async () => undefined,
					},
				}).pipe(
					Effect.provideService(Scope.Scope, scope),
					Effect.provideService(AtomRegistry.AtomRegistry, decoy),
				),
			);
			await router.load();
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioShell"]')).not.toBeNull(),
		);
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioItemForm"]')).not.toBeNull(),
		);
		expect(readProjectFn).toHaveBeenCalledWith("independent project");
		expect(Reflect.get(window, "serakkiStudio")).toBeUndefined();
	} finally {
		decoy.dispose();
	}
});

it("cancels a pending successor load and joins the active Board before retiring the mounted entry", async () => {
	const { router, scope } = await mountFn("/studio/independent%20project/items/list");
	await act(async () => {
		await router.load();
	});
	const owner = RendererRuntime.runSync(StudioBoardGameResource);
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
			to: "/studio/$projectId/items/list",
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

it("preserves the exact launcher project identity through browser history and restores its workspace after remount", async () => {
	const targetProject = browserProject;
	const originalUrl = window.location.href;
	const entryUrl = new URL(
		`/?${new URLSearchParams({
			projectId: encodeRouteIdFn(targetProject.projectId),
		})}`,
		window.location.origin,
	);
	const queryId = Result.getOrThrowWith(
		decodeRouteIdFn(entryUrl.searchParams.get("projectId") ?? ""),
		(message) => new Error(message),
	);
	expect(queryId).toBe(targetProject.projectId);
	const encodedId = encodeURIComponent(encodeRouteIdFn(queryId));
	window.history.replaceState(null, "", `/studio/${encodedId}/items/${U.water}/form/identity`);
	const history = createBrowserHistory();
	let reopenedHistory: RouterHistory | undefined;
	try {
		const first = await mountFn(history);
		await act(async () => {
			await first.router.load();
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioItemForm"]')).not.toBeNull(),
		);
		expect(readProjectFn).toHaveBeenLastCalledWith(targetProject.projectId);
		await act(async () => {
			await first.router.navigate({
				to: "/studio/$projectId",
				params: {
					projectId: targetProject.projectId,
				},
			});
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioDashboard"]')).not.toBeNull(),
		);
		expect(
			document
				.querySelector('[data-workspace-id="dashboard"]')
				?.getAttribute("data-ui-current"),
		).toBe("true");
		const itemsLink = document.querySelector<HTMLAnchorElement>(
			'[data-ui="StudioDashboard"] [data-action="open workspace items"]',
		);
		if (itemsLink === null) throw new Error("Missing dashboard Items destination.");
		const dashboardPath = window.location.pathname;
		await act(async () => itemsLink.click());
		await vi.waitFor(() =>
			expect(
				first.router.state.matches.some(
					(match) => match.routeId === "/_app/studio/$projectId/items/list",
				),
			).toBe(true),
		);
		expect(
			document
				.querySelector('[data-ui="StudioWorkspaceGroup"][data-workspace-group="game"]')
				?.getAttribute("data-ui-current"),
		).toBe("true");
		expect(
			document
				.querySelector('[data-workspace-id="dashboard"]')
				?.getAttribute("data-ui-current"),
		).toBe("false");
		const backLink = document.querySelector<HTMLAnchorElement>(
			'[data-action="go back"]',
		);
		if (backLink === null) throw new Error("Missing Items Back link.");
		await act(async () => {
			backLink.click();
			await vi.waitFor(() => expect(window.location.pathname).toBe(dashboardPath));
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioDashboard"]')).not.toBeNull(),
		);
		await act(async () => {
			await first.router.navigate({
				to: "/studio/$projectId/images",
				params: {
					projectId: targetProject.projectId,
				},
			});
		});
		const savedPath = window.location.pathname;
		await act(async () => {
			await Effect.runPromise(Scope.close(first.scope, Exit.void));
		});
		history.destroy();
		reopenedHistory = createBrowserHistory();
		const reopened = await mountFn(reopenedHistory);
		await act(async () => {
			await reopened.router.load();
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioImageManager"]')).not.toBeNull(),
		);
		const params = reopened.router.state.matches.find(
			(entry) => entry.routeId === "/_app/studio/$projectId",
		)?.params;
		expect(params !== undefined && "projectId" in params ? params.projectId : undefined).toBe(
			targetProject.projectId,
		);
		expect(window.location.pathname).toBe(savedPath);
	} finally {
		history.destroy();
		reopenedHistory?.destroy();
		window.history.replaceState(null, "", originalUrl);
	}
});

it("retains the entire Board release Cause at the mounted Studio Scope boundary", async () => {
	const { router, scope } = await mountFn("/studio/independent%20project/items/list");
	await act(async () => {
		await router.load();
	});
	const owner = RendererRuntime.runSync(StudioBoardGameResource);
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
		expect(payload.reasons.map((reason) => reason._tag)).toEqual(
			cause.reasons.map((reason) => reason._tag),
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

it("returns a failed project load through the selected host instead of a Launcher route", async () => {
	const { router, leaveFn } = await mountFn("/studio/missing/items/list");
	await act(async () => {
		await router.load();
	});
	await vi.waitFor(() =>
		expect(document.querySelector('[data-ui="StudioProjectErrorPage"]')).not.toBeNull(),
	);
	const back = document.querySelector<HTMLButtonElement>(
		'[data-ui="StudioProjectErrorPage"] button',
	);
	if (back === null) throw new Error("Project recovery is missing.");
	await act(async () => {
		back.click();
	});
	expect(leaveFn).toHaveBeenCalledExactlyOnceWith("back", expect.any(AbortSignal));
	expect(router.state.location.pathname).toBe("/studio/missing/items/list");
});

it("settles an already admitted React render acknowledgement when its Studio view is retired", async () => {
	const { router, scope } = await mountFn(
		`/studio/independent%20project/items/${U.water}/form/identity`,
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
		expect(acknowledgementResult).toBeUndefined();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	});
	expect(acknowledgementResult).toBe(false);
});
