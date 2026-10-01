import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { Effect } from "effect";
import { RegistryContext } from "@effect/atom-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";

import type { EditorProjectTransport } from "~electron/contract/editor/EditorProjectTransport";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { Project, ProjectCommit } from "~/project-authoring/type/Project";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

export const projectAtom = EditorProjectAtom("form-validation");

export const createFixture = async () => {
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
	let project: Project = {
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
	const writeFn = vi.fn(async (request: EditorProjectTransport.UpsertItemRequest) => {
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
		const commit: ProjectCommit = {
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
		controller = useFormController({
			initialItem: item,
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
		publishFn: async (next: Project) => {
			project = next;
			await act(async () =>
				RendererAtomRegistry.set(projectAtom, {
					project,
				}),
			);
		},
		disposeFn: async () => {
			await act(async () => root.unmount());
			releaseFn();
			host.remove();
		},
	};
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer)));
afterAll(() => RendererRuntime.dispose());
