import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { RegistryContext } from "@effect/atom-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

export const projectAtom = EditorProjectAtom("form-validation");

export const createFixture = async (enableCapability?: OptionalCapability) => {
	const item = ItemSchema.parse({
		...editorTestConfig.items.water,
		lines: [
			{
				uid: "own-line",
				title: "Produce",
				runtimeMs: 100,
				input: [],
				rules: [],
				default: true,
			},
		],
	});
	let project: ProjectPayloadSchema.Type = {
		projectId: "form-validation",
		title: editorTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		resources: editorTestResources,
		config: prepareGameConfigFn({
			...editorTestConfig,
			items: {
				water: item,
			},
		}),
	};
	const initialProject = project;
	const releaseFn = RendererAtomRegistry.mount(projectAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: project,
	});
	const writeFn = vi.fn(async (request: TestEditorProjectTransport.UpsertItemRequest) => {
		if (request.expectedRevision !== project.revision)
			return {
				type: "failure",
				error: {
					operation: "upsert-item",
					reason: "revision-conflict",
					message: "Stale form revision.",
				},
			};
		const saved = ItemSchema.parse(request.item);
		const { resources: _resources, ...record } = project;
		const commit: ProjectCommitPayloadSchema.Type = {
			...record,
			previousRevision: project.revision,
			revision: project.revision + 1,
			updatedAtMs: project.updatedAtMs + 1,
			config: {
				...project.config,
				itemById: new Map(project.config.itemById).set(saved.uid, saved),
			},
		};
		project = {
			...project,
			...commit,
		};
		return {
			type: "success",
			value: serializeProjectFn(commit),
		};
	});
	vi.stubGlobal("serakki", {
		editor: {
			readProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(project),
			}),
			upsertItemFn: writeFn,
		},
	});
	let controller: useFormController.Output | undefined;
	let changeTitleFn: ((value: string) => void) | undefined;
	const onInvalidSectionFn = vi.fn();
	const Probe = () => {
		const canonical = useEditorProject();
		controller = useFormController({
			enableCapability,
			initialItem: canonical.config.itemById.get(item.uid) ?? item,
			isNew: false,
			onInvalidSectionFn,
		});
		return (
			<controller.form.Field name="title">
				{(field) => {
					changeTitleFn = field.handleChange;
					return (
						<input
							value={field.state.value}
							onChange={(event) => field.handleChange(event.target.value)}
						/>
					);
				}}
			</controller.form.Field>
		);
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const translator = {
		textFn: (key: string) => key,
	};
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<TranslationContext value={translator}>
					<Probe />
				</TranslationContext>
			</RegistryContext.Provider>,
		),
	);
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Form controller did not mount.");
		return controller;
	};
	return {
		project: initialProject,
		item,
		writeFn,
		readControllerFn,
		onInvalidSectionFn,
		unsaved: RendererRuntime.runSync(EditorUnsavedChanges),
		changeTitleFn: async (value: string) => {
			if (changeTitleFn === undefined) throw new Error("Title field did not register.");
			await act(async () => changeTitleFn?.(value));
		},
		publishFn: async (next: ProjectPayloadSchema.Type, beforePublishFn?: () => void) => {
			project = next;
			await act(async () => {
				beforePublishFn?.();
				RendererAtomRegistry.set(projectAtom, {
					project,
				});
			});
		},
		disposeFn: async () => {
			await act(async () => root.unmount());
			releaseFn();
			host.remove();
		},
	};
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));

// This lower draft suite leaves UI Shell admission to the routed lifecycle proofs.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
