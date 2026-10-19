import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";

import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	return {
		project,
		navigate: vi.fn(),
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
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: () => "blob:hero",
}));
import { useEditorVisualEditController } from "~/resource-authoring/ui/useEditorVisualEditController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("guards an unsaved Image title when leaving Edit for Project and preserves the draft on cancel", async () => {
	state.project = {
		projectId: "project",
		title: "Project",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 2,
		revision: 3,
		config: prepareGameConfigFn(editorTestConfig),
		resources: editorTestResources,
	};
	const unsaved = RendererRuntime.runSync(EditorUnsavedChanges);
	RendererAtomRegistry.set(EditorUnsavedChangesOwnerAtom, unsaved);
	let controller!: useEditorVisualEditController.Output;
	const Probe = () => {
		controller = useEditorVisualEditController({
			type: "image",
			filter: "all",
			query: "",
			resourceUid: "hero",
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<Probe />
				</RegistryContext.Provider>,
			),
		);
		await act(async () => controller.setTitleFn("New hero"));
		expect(
			await unsaved.requestLeaveFn({
				routeId: "/desktop/studio/$projectId/images/$resourceUid/edit",
				fullPath: "/desktop/studio/$projectId/images/$resourceUid/edit",
				params: {
					projectId: "project",
					resourceUid: "hero",
				},
				pathname: "/desktop/studio/project/images/hero/edit",
				search: {},
			}),
		).toBe(true);
		let leaving!: Promise<boolean>;
		await act(async () => {
			leaving = unsaved.requestLeaveFn({
				routeId: "/desktop/studio/$projectId/project/form/$sectionId",
				fullPath: "/desktop/studio/$projectId/project/form/$sectionId",
				params: {
					projectId: "project",
					sectionId: "images",
				},
				pathname: "/desktop/studio/project/project/form/images",
				search: {},
			});
		});
		expect(unsaved.getSnapshotFn().promptOpen).toBe(true);
		await act(async () => {
			await unsaved.decideFn("cancel");
			expect(await leaving).toBe(false);
		});
		expect(controller.title).toBe("New hero");
	} finally {
		await act(async () => root.unmount());
	}
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
