import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { RouterProvider, createMemoryHistory, type RouterHistory } from "@tanstack/react-router";
import { type Cause, Deferred, Effect, Exit, Layer, Scope } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { RegistryContext } from "@effect/atom-react";

import { createStudioTestRouterFx } from "./createStudioTestRouterFx";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

// Mock factories read this state lazily; Vitest cannot export a `vi.hoisted` binding.
export const boardRelease: {
	cause?: Cause.Cause<unknown>;
} = {};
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
export const project: ProjectPayloadSchema.Type = {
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
export const browserProject = {
	...project,
	projectId: "~browser.v2 /?%# 🦄\ud800",
};
export const enteredSlow = Effect.runSync(Deferred.make<void>());
export const releaseSlow = Effect.runSync(Deferred.make<void>());
export const readProjectFn = vi.fn((projectId: string) =>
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
export const scopes: Scope.Closeable[] = [];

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

export const mountStudioRouteSessionFx = Effect.fn("mountStudioRouteSessionFx")(function* ({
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

export const mountFn = async (path: string | RouterHistory) => {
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
