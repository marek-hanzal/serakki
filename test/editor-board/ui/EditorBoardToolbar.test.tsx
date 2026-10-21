// @vitest-environment jsdom

import { RegistryContext, scheduleTask, useAtomValue } from "@effect/atom-react";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorBoardGameAtom } from "~/editor-board/atom/EditorBoardGameAtom";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { EditorBoardToolbar } from "~/editor-board/ui/EditorBoardToolbar";

import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { failedCreationProject } from "../fx/createEditorBoardGameResourceFx.release.test/failedCreationProject";

vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));

// This scenario isolates live-Space/template wiring; real Shell admission has its own routed regression.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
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
					projectId: "failed-editor-board",
				},
			},
		],
	}),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("applies the selected template only to the live viewed Space", async () => {
	const project = {
		...failedCreationProject,
		config: {
			...failedCreationProject.config,
			templates: [
				...failedCreationProject.config.templates!,
				{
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
		createEditorBoardGameResourceFx().pipe(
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
	registry.set(EditorBoardGameResourceOwnerAtom, owner);
	const releaseProjectFn = registry.mount(EditorProjectAtom(project.projectId));
	registry.set(EditorProjectAtom(project.projectId), {
		replacement: project,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const Toolbar = () => {
		const state = useAtomValue(EditorBoardGameAtom);
		return state.type === "ready" ? (
			<EditorBoardToolbar
				game={state.resource.game}
				project={project}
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
			'[data-ui="EditorBoardTemplate"] input',
		);
		if (input === null) throw new Error("Template selector is missing.");
		return input;
	};
	const selectPartialFn = async () => {
		await act(async () => readSelectorFn().click());
		await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
		const option = [
			...document.querySelectorAll<HTMLButtonElement>(
				'[data-ui="EditorSearchComboboxOption"]',
			),
		].find((entry) => entry.textContent?.includes("Partial layout"));
		if (option === undefined) throw new Error("Partial template option is missing.");
		await act(async () => option.click());
	};
	try {
		await Effect.runPromise(owner.syncFx(project));
		const first = readGameFn();
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<TranslationTestProvider>
						<Toolbar />
					</TranslationTestProvider>
				</RegistryContext.Provider>,
			),
		);
		await selectPartialFn();
		expect(first.getSnapshotFn().templateUidBySpace).toEqual({
			0: "initial",
			7: "partial",
		});
	} finally {
		await act(async () => root.unmount());
		container.remove();
		releaseProjectFn();
		registry.dispose();
		await Effect.runPromise(owner.shutdownFx);
		await RendererRuntime.dispose();
	}
});
