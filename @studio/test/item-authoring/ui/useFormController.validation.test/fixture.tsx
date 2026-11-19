import {
	StudioTestUids as U,
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { RegistryContext } from "@effect/atom-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import { useFormController } from "~studio/item-authoring/ui/useFormController";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const projectAtom = StudioProjectAtom("form-validation");

export const createFixture = async (enableCapability?: OptionalCapability) => {
	const item = ItemSchema.parse({
		...studioTestConfig.items[U.water],
		interval:
			enableCapability === "interval"
				? undefined
				: [
						{
							uid: 2001,
							intervalMs: 1000,
							type: "sequence",
							outcome: [
								{
									type: "time",
									time: 720,
								},
							],
						},
					],
	});
	let project: ProjectPayloadSchema.Type = {
		projectId: "form-validation",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		resources: studioTestResources,
		config: prepareGameConfigFn({
			...studioTestConfig,
			items: {
				[U.water]: item,
			},
		}),
	};
	const initialProject = project;
	const releaseFn = RendererAtomRegistry.mount(projectAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: project,
	});
	const writeFn = vi.fn(async (request: TestStudioProjectTransport.UpsertItemRequest) => {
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
		const commit: ProjectCommitPayloadSchema.Type = {
			...project,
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
	vi.stubGlobal("serakkiStudio", {
		studio: {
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
		const canonical = useStudioProject();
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
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Probe />
				</StudioEntryProvider>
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
		unsaved: RendererRuntime.runSync(StudioUnsavedChanges),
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
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));

// This lower draft suite leaves UI Shell admission to the routed lifecycle proofs.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
