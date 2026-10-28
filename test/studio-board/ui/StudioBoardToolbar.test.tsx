// @vitest-environment jsdom

import { RegistryContext, scheduleTask, useAtomValue } from "@effect/atom-react";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioBoardGameAtom } from "~/studio-board/atom/StudioBoardGameAtom";
import { StudioBoardGameResourceOwnerAtom } from "~/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { createStudioBoardGameResourceFx } from "~/studio-board/fx/createStudioBoardGameResourceFx";
import { StudioBoardToolbar } from "~/studio-board/ui/StudioBoardToolbar";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

import { failedCreationProject } from "../fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";

vi.mock("~/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: () => null,
}));
vi.mock("~/authoring-shell/ui/StudioPageHelp", () => ({
	StudioPageHelp: () => null,
}));

// This scenario isolates live-Space/template wiring; real Shell admission has its own routed regression.
vi.mock("~/authoring-shell/ui/useStudioShellNavigation", () => ({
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
				routeId: "/desktop/studio/$projectId/board",
				params: {
					projectId: "failed-studio-board",
				},
			},
		],
	}),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("edits the live template and time without changing the saved project or gameplay mode", async () => {
	const project = {
		...failedCreationProject,
		config: {
			...failedCreationProject.config,
			templates: [
				...failedCreationProject.config.templates!,
				{
					atmosphereUid: "atmosphere:default",
					uid: "partial",
					title: "Partial layout",
					width: 3,
					height: 1,
					board: [
						{
							itemUid: "water",
							x: 2,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpace: 7,
				spaces: [
					{
						space: 0,
						templateUid: "initial",
					},
					{
						space: 7,
						templateUid: "initial",
					},
				],
			},
		},
	};
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: Effect.succeed({
					readUrlFn: ({ resourceUid }: ProjectResourceUrls.Identity) => resourceUid,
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
			'[data-ui="StudioBoardTemplate"] input',
		);
		if (input === null) throw new Error("Template selector is missing.");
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
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Toolbar />
				</RegistryContext.Provider>,
			),
		);
		await selectPartialFn();
		expect(first.getSnapshotFn().templateUidBySpace).toEqual({
			0: "initial",
			7: "partial",
		});
		const input = container.querySelector<HTMLInputElement>('[data-ui="StudioBoardTimeInput"]');
		if (input === null) throw new Error("Board time input is missing.");
		const beforeTime = first.getSnapshotFn();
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
			Effect.runPromise(
				first.runFx(
					advanceRuntimeElapsedFx({
						elapsedMs: 6000,
					}),
				),
			),
		);
		expect(input.value).toBe("14:25");
		await act(async () =>
			input.dispatchEvent(
				new FocusEvent("focusout", {
					bubbles: true,
				}),
			),
		);
		expect(first.getSnapshotFn()).toEqual({
			...beforeTime,
			time: 865,
		});
		for (const [phase, time] of [
			[
				"dawn",
				360,
			],
			[
				"noon",
				720,
			],
			[
				"dusk",
				1080,
			],
			[
				"midnight",
				0,
			],
		] as const) {
			await act(async () =>
				container
					.querySelector<HTMLButtonElement>(
						'[data-action="choose studio board time phase"]',
					)!
					.click(),
			);
			await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
			await act(async () =>
				document
					.querySelector<HTMLButtonElement>(`[data-action="choose ${phase}"]`)!
					.click(),
			);
			expect(first.getSnapshotFn().time).toBe(time);
		}
		expect(input.value).toBe("00:00");
		await act(async () =>
			Effect.runPromise(
				first.runFx(
					advanceRuntimeElapsedFx({
						elapsedMs: 6000,
					}),
				),
			),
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
		expect(first.getSnapshotFn().time).toBe(720);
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
