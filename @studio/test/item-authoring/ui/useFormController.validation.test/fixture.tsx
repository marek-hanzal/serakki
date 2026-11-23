import {
	StudioTestUids as U,
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { RegistryContext } from "@effect/atom-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import { useFormController } from "~studio/item-authoring/ui/useFormController";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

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
									timeOfDayMs: 43_200_000,
								},
							],
						},
					],
	});
	let project: ProjectPayloadSchema.Type = {
		projectId: "form-validation",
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
	const writeFn = vi.fn<TestRendererApi.Api["studio"]["replaceConfigFn"]>(async (request) => {
		if (request.expectedRevision !== project.revision)
			return {
				type: "failure",
				error: {
					operation: "replace-config",
					reason: "revision-conflict",
					message: "Stale form revision.",
				},
			};
		const commit: ProjectCommitPayloadSchema.Type = {
			...project,
			previousRevision: project.revision,
			revision: project.revision + 1,
			updatedAtMs: project.updatedAtMs + 1,
			config: prepareGameConfigFn(request.config),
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
			replaceConfigFn: writeFn,
		},
	});
	let controller: useFormController.Output | undefined;
	const Probe = () => {
		const canonical = useStudioProject();
		controller = useFormController({
			enableCapability,
			initialItem: canonical.config.itemById.get(item.uid) ?? item,
			isNew: false,
			sectionId: "identity",
			seed: {},
			selection: {},
		});
		return null;
	};
	// The process leave owner exists before the draft registers with it.
	const unsaved = RendererRuntime.runSync(StudioUnsavedChanges);
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<Probe />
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
		onInvalidSectionFn: navigation.openInvalidSectionFn,
		/** Whether routed form actions are admitted; restored to `true` by `disposeFn`. */
		setCanActFn: (canAct: boolean) => {
			navigation.canAct = canAct;
		},
		unsaved,
		changeTitleFn: async (title: string) => {
			await act(async () =>
				readControllerFn().editFn({
					title,
				}),
			);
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
			navigation.canAct = true;
			await act(async () => root.unmount());
			releaseFn();
			host.remove();
		},
	};
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

const navigation = vi.hoisted(() => ({
	canAct: true,
	openInvalidSectionFn: vi.fn(async () => undefined),
}));

// Routed action admission is covered by the lifecycle suite; this fixture only toggles its verdict.
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => navigation.canAct,
		navigateFn: async () => undefined,
		discardFn: async () => undefined,
	}),
}));

// Destinations are routed elsewhere; this fixture records only the invalid-section request.
vi.mock("~studio/item-authoring/ui/useItemFormNavigation", () => ({
	useItemFormNavigation: () => ({
		listLocation: {},
		detailLocation: {},
		openInvalidSectionFn: navigation.openInvalidSectionFn,
		discardFn: async () => undefined,
	}),
}));

// This lower draft suite leaves UI Shell admission to the routed lifecycle proofs.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
