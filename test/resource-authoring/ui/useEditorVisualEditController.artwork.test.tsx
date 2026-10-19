import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect as EffectModule } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
	ProjectRepository as ProjectRepositoryContext,
	ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import type { EditorResourceFiles as EditorResourceFilesContext } from "~/resource-authoring/service/EditorResourceFiles";
import type { ProjectWriteAdmission as ProjectWriteAdmissionContext } from "~/project-authoring/service/ProjectWriteAdmission";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import { EditorTextControl } from "~/editor-control/ui/EditorValueControls";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	return {
		project,
		navigate: vi.fn(async (_target: object) => undefined),
		replaceResource: vi.fn(),
	};
});

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useRouter: () => ({
		buildLocation: (target: object) => target,
	}),
}));

// These scenarios isolate draft persistence; routed admission is covered by EditorResourceEdit.admission.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: (target: object, replace: boolean) =>
			state.navigate({
				...target,
				replace,
			}),
	}),
}));

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));

vi.mock("~/artwork-authoring/ui/useEditorArtworkByUid", () => ({
	useEditorArtworkByUid: (resourceUid: string) =>
		state.project?.resources.find(({ uid }) => uid === resourceUid),
}));

vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: () => "blob:resource",
}));

vi.mock("~/authoring-session/ui/useEditorUnsavedChangesRegistration", () => ({
	useEditorUnsavedChangesRegistration: () => undefined,
}));

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { ProjectRepository } = await import("~/project-authoring/service/ProjectRepository");
	const { ProjectWriteAdmission } = await import(
		"~/project-authoring/service/ProjectWriteAdmission"
	);
	const { createProjectWriteAdmissionFx } = await import(
		"~/project-authoring/fx/createProjectWriteAdmissionFx"
	);
	const { EditorResourceFiles } = await import(
		"~/resource-authoring/service/EditorResourceFiles"
	);
	const { createTestEditorResourceReplacementFx } = await import(
		"~test/support/fx/createTestEditorResourceReplacementFx"
	);
	const resourceFiles = Effect.runSync(
		createTestEditorResourceReplacementFx(
			(file) => readTestRendererApiFn().file.readPathFn(file),
			(props) => repository.replaceResourceFx(props),
		),
	);
	const admission = Effect.runSync(createProjectWriteAdmissionFx);
	const repository = {
		...UnavailableEditorProjectRepository,
		replaceResourceFx: (...args: ReadonlyArray<unknown>) => state.replaceResource(...args),
	} satisfies ProjectRepositoryService;
	const provideRepositoryFn = (
		effect: EffectModule.Effect<
			unknown,
			unknown,
			ProjectRepositoryContext | ProjectWriteAdmissionContext | EditorResourceFilesContext
		>,
	) =>
		effect.pipe(
			Effect.provideService(ProjectRepository, repository),
			Effect.provideService(ProjectWriteAdmission, admission),
			Effect.provideService(EditorResourceFiles, resourceFiles),
		);
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) => effect,
			contextEffect: provideRepositoryFn(
				Effect.context<
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
				>(),
			),
			runPromise: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
				>,
			) => Effect.runPromise(provideRepositoryFn(effect)),
			runPromiseExit: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
				>,
			) => Effect.runPromiseExit(provideRepositoryFn(effect)),
			runSync: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
				>,
			) => Effect.runSync(provideRepositoryFn(effect)),
		},
	};
});

import { useEditorVisualEditController } from "~/resource-authoring/ui/useEditorVisualEditController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const registries: AtomRegistry.AtomRegistry[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	state.navigate.mockClear();
	state.replaceResource.mockReset();
	document.body.replaceChildren();
});

describe("useEditorVisualEditController", () => {
	it("rejects an empty title before persistence", async () => {
		state.project = {
			projectId: "project",
			title: editorTestPayload.config.meta.title,
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 2,
			revision: 3,
			config: prepareGameConfigFn(editorTestPayload.config),
			resources: editorTestResources,
		};
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const Probe = () => {
			const controller = useEditorVisualEditController({
				type: "artwork",
				filter: "all",
				query: "",
				resourceUid: "item-water",
			});
			return createElement(
				"div",
				null,
				createElement(EditorTextControl, {
					error: controller.titleError,
					label: "Title",
					onChangeFn: controller.setTitleFn,
					value: controller.title,
				}),
				createElement(
					"button",
					{
						onClick: () => void controller.saveFn(),
						type: "button",
					},
					"Save",
				),
				controller.error === undefined
					? null
					: createElement("p", null, String(controller.error)),
			);
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(Probe),
				),
			);
		});
		const input = container.querySelector<HTMLInputElement>("input");
		const save = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Save",
		);
		if (input === null || save === undefined) throw new Error("Artwork edit probe missing.");
		const valueSetter = Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set;
		if (valueSetter === undefined) throw new Error("Native input setter missing.");
		await act(async () => {
			valueSetter.call(input, "   ");
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await act(async () => {
			save.click();
			await Promise.resolve();
			await Promise.resolve();
		});
		await act(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => resolve());
				}),
		);

		expect(input.dataset.uiInvalid).toBe("true");
		expect(container.textContent).toContain("Title: Artwork title must not be empty.");
		expect(document.activeElement).toBe(input);
		expect(state.replaceResource).not.toHaveBeenCalled();
		expect(state.navigate).not.toHaveBeenCalled();
	});
});
