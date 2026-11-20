// long-file: 289 lines; one live Board toolbar scenario: template and time edits on a real worker session share one harness.
// @vitest-environment jsdom

import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { RegistryContext, scheduleTask, useAtomValue } from "@effect/atom-react";
import { Effect, Exit, Layer, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioBoardGameAtom } from "~studio/studio-board/atom/StudioBoardGameAtom";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { StudioBoardToolbar } from "~studio/studio-board/ui/StudioBoardToolbar";

import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";

import { failedCreationProject } from "../fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

vi.mock("~studio/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: () => null,
}));
vi.mock("~studio/authoring-shell/ui/StudioPageHelp", () => ({
	StudioPageHelp: () => null,
}));

// This scenario isolates live-Space/template wiring; real Shell admission has its own routed regression.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
vi.mock("@tanstack/react-router", async (originalFn) => ({
	...(await originalFn<typeof import("@tanstack/react-router")>()),
	useRouter: () => ({
		state: {
			location: {},
		},
		matchRoutes: () => [
			{
				routeId: "/_app/studio/$projectId/board",
				fullPath: "/studio/$projectId/board",
				params: {
					projectId: "failed-studio-board",
				},
				search: {},
			},
		],
	}),
}));

let transportScope: Scope.Closeable;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.unstubAllGlobals();
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("edits the live template and time without changing the saved project or gameplay mode", async () => {
	const project = {
		...failedCreationProject,
		config: prepareGameConfigFn({
			...serializeGameConfigFn(failedCreationProject.config),
			spaces: [
				...failedCreationProject.config.spaces!,
				{
					atmosphereUid: U.atmosphere,
					mask: [],
					uid: 2001,
					title: "Partial layout",
					width: 3,
					height: 1,
					board: [
						{
							itemUid: U.water,
							x: 2,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpaceUid: U.initial,
				initialSpaceUids: [
					U.initial,
				],
			},
		}),
	};
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: () =>
					Effect.succeed({
						readUrlFn: ({ resourceUid }: ProjectResourceUrls.Identity) =>
							String(resourceUid),
					}),
			}),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
		),
	);
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(StudioBoardGameResourceOwnerAtom, owner);
	const releaseProjectFn = registry.mount(StudioProjectAtom(project.projectId));
	registry.set(StudioProjectAtom(project.projectId), {
		replacement: project,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const Toolbar = () => {
		const state = useAtomValue(StudioBoardGameAtom);
		return state.type === "ready" ? (
			<StudioBoardToolbar
				game={state.resource.game}
				project={project}
				previewLanguage="en"
				onPreviewLanguageChangeFn={() => undefined}
			/>
		) : null;
	};
	const readGameFn = () => {
		const state = Effect.runSync(SubscriptionRef.get(owner.state));
		if (state.type !== "ready") throw new Error("Board is not ready.");
		return state.resource.game;
	};
	const readSelectorFn = () => {
		const input = container.querySelector<HTMLInputElement>(
			'[data-ui="StudioBoardSpace"] input',
		);
		if (input === null) throw new Error("Space selector is missing.");
		return input;
	};
	const selectPartialFn = async () => {
		await act(async () => readSelectorFn().click());
		await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
		const option = [
			...document.querySelectorAll<HTMLButtonElement>(
				'[data-ui="StudioSearchComboboxOption"]',
			),
		].find((entry) => entry.textContent?.includes("Partial layout"));
		if (option === undefined) throw new Error("Partial template option is missing.");
		await act(async () => option.click());
	};
	try {
		await Effect.runPromise(owner.syncFx(project));
		const first = readGameFn();
		await Effect.runPromise(owner.setModeFx("manual", first));
		await first.requestFn({
			op: "session.activate",
			payload: {},
		});
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<StudioEntryProvider value="/studio/$projectId">
						<Toolbar />
					</StudioEntryProvider>
				</RegistryContext.Provider>,
			),
		);
		await selectPartialFn();
		await act(async () =>
			vi.waitFor(() => expect(first.getStatusFn().currentSpaceUid).toBe(2001)),
		);
		const input = container.querySelector<HTMLInputElement>('[data-ui="StudioBoardTimeInput"]');
		if (input === null) throw new Error("Board time input is missing.");
		const beforeTime = await first.requestFn({
			op: "board.read",
			payload: {},
		});
		await act(async () => {
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
				input,
				"14:25",
			);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await act(async () =>
			first.requestFn({
				op: "simulation.advance",
				payload: {
					steps: 60,
				},
			}),
		);
		expect(input.value).toBe("14:25");
		await act(async () => input.focus());
		const wheel = new WheelEvent("wheel", {
			deltaY: -100,
			cancelable: true,
			bubbles: true,
		});
		await act(async () => input.dispatchEvent(wheel));
		expect(wheel.defaultPrevented).toBe(true);
		expect(input.value).toBe("14:30");
		expect(first.getStatusFn().worldTime).not.toBe(870);
		await act(async () => input.blur());
		await act(async () => vi.waitFor(() => expect(first.getStatusFn().worldTime).toBe(870)));
		const afterTime = await first.requestFn({
			op: "board.read",
			payload: {},
		});
		if (beforeTime.value.kind !== "ready" || afterTime.value.kind !== "ready")
			throw new Error("The live Board disappeared while editing time.");
		expect(afterTime.value.board.boardEpoch).toBe(beforeTime.value.board.boardEpoch);
		expect(afterTime.value.board.actors).toEqual(beforeTime.value.board.actors);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-action="choose studio board time phase"]')!
				.click(),
		);
		await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
		await act(async () =>
			document.querySelector<HTMLButtonElement>('[data-action="choose midnight"]')!.click(),
		);
		await act(async () => vi.waitFor(() => expect(first.getStatusFn().worldTime).toBe(0)));
		expect(input.value).toBe("00:00");
		await act(async () =>
			first.requestFn({
				op: "simulation.advance",
				payload: {
					steps: 60,
				},
			}),
		);
		expect(input.value).toBe("00:02");
		await act(async () => {
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
				input,
				"12",
			);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await act(async () =>
			input.dispatchEvent(
				new FocusEvent("focusout", {
					bubbles: true,
				}),
			),
		);
		await act(async () => vi.waitFor(() => expect(first.getStatusFn().worldTime).toBe(720)));
		expect(input.value).toBe("12:00");
		expect(Effect.runSync(SubscriptionRef.get(owner.manualMode))).toBe(true);
		expect(project.config.start.time).toBe(720);
	} finally {
		await act(async () => root.unmount());
		container.remove();
		releaseProjectFn();
		registry.dispose();
		await Effect.runPromise(owner.shutdownFx);
		await RendererRuntime.dispose();
	}
});
