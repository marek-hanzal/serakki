import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect as EffectModule } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

import type {
	ProjectRepository as ProjectRepositoryContext,
	ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import type { EditorBoardGameResource as EditorBoardGameResourceContext } from "~/editor-board/service/EditorBoardGameResource";
import type { EditorResourceFiles as EditorResourceFilesContext } from "~/resource-authoring/service/EditorResourceFiles";
import type { ProjectWriteAdmission as ProjectWriteAdmissionContext } from "~/project-authoring/service/ProjectWriteAdmission";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import type { EditorUnsavedChangesSession } from "~/authoring-session/service/EditorUnsavedChanges";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	let session: EditorUnsavedChangesSession | undefined;
	return {
		project,
		navigate: vi.fn(async (_target: object) => undefined),
		replaceResource: vi.fn(),
		session,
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
		projectFn().resources.find(({ uid }) => uid === resourceUid),
}));

vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: () => "blob:resource",
}));

vi.mock("~/authoring-session/ui/useEditorUnsavedChangesRegistration", () => ({
	useEditorUnsavedChangesRegistration: (session: typeof state.session) => {
		state.session = session;
	},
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
	const { EditorBoardGameResource } = await import(
		"~/editor-board/service/EditorBoardGameResource"
	);
	const { createEditorBoardGameResourceFx } = await import(
		"~/editor-board/fx/createEditorBoardGameResourceFx"
	);
	const board = Effect.runSync(
		createEditorBoardGameResourceFx().pipe(
			EffectModule.provideService(
				ProjectResourceUrls,
				EffectModule.runSync(
					createHttpProjectResourceUrlsFx({
						baseUrl: "http://localhost/api",
					}),
				),
			),
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(
					createTestApplicationDiagnosticsFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.diagnostics,
					),
				),
			),
		),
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
		readProjectFx: () => Effect.succeed(projectFn()),
		replaceResourceFx: (...args: ReadonlyArray<unknown>) => state.replaceResource(...args),
	} satisfies ProjectRepositoryService;
	const provideRepositoryFn = (
		effect: EffectModule.Effect<
			unknown,
			unknown,
			| ProjectRepositoryContext
			| ProjectWriteAdmissionContext
			| EditorResourceFilesContext
			| EditorBoardGameResourceContext
		>,
	) =>
		effect.pipe(
			Effect.provideService(ProjectRepository, repository),
			Effect.provideService(ProjectWriteAdmission, admission),
			Effect.provideService(EditorResourceFiles, resourceFiles),
			Effect.provideService(EditorBoardGameResource, board),
		);
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) => effect,
			contextEffect: provideRepositoryFn(
				Effect.context<
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
					| EditorBoardGameResourceContext
				>(),
			),
			runPromise: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
					| EditorBoardGameResourceContext
				>,
			) => Effect.runPromise(provideRepositoryFn(effect)),
			runPromiseExit: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
					| EditorBoardGameResourceContext
				>,
			) => Effect.runPromiseExit(provideRepositoryFn(effect)),
			runSync: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| EditorResourceFilesContext
					| EditorBoardGameResourceContext
				>,
			) => Effect.runSync(provideRepositoryFn(effect)),
		},
	};
});

import { useEditorVisualEditController } from "~/resource-authoring/ui/useEditorVisualEditController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const projectFn = (): ProjectPayloadSchema.Type => {
	if (state.project === undefined) throw new Error("Expected a mounted project.");
	return state.project;
};

const sessionFn = (): EditorUnsavedChangesSession => {
	if (state.session === undefined) throw new Error("Expected an unsaved session.");
	return state.session;
};

const registries: AtomRegistry.AtomRegistry[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	state.navigate.mockClear();
	state.replaceResource.mockReset();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

const mountEditor = async () => {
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
	state.replaceResource.mockImplementation(() => EffectModule.succeed(projectFn()));
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	let controller!: useEditorVisualEditController.Output;
	const renders: Array<{
		readonly title: string;
		readonly dirty: boolean;
	}> = [];
	const Probe = ({ resourceUid = "item-water" }: { readonly resourceUid?: string }) => {
		controller = useEditorVisualEditController({
			type: "artwork",
			filter: "all",
			query: "",
			resourceUid,
		});
		renders.push({
			title: controller.title,
			dirty: controller.dirty,
		});
		return null;
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () =>
		root.render(
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(Probe),
			),
		),
	);
	return {
		read: () => controller,
		renders,
		rerender: (resourceUid = "item-water") =>
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(Probe, {
						resourceUid,
					}),
				),
			),
		unmount: () => root.render(null),
	};
};

it("keeps an admitted title edit fixed while preserving identity", async () => {
	const editor = await mountEditor();
	let finish!: () => void;
	state.replaceResource.mockImplementation(({ resourceUid, resource }) =>
		EffectModule.promise(
			() =>
				new Promise<ProjectPayloadSchema.Type>((resolve) => {
					finish = () => {
						state.project = {
							...projectFn(),
							revision: 4,
							resources: projectFn().resources.map((candidate) =>
								candidate.uid === resourceUid ? resource : candidate,
							),
						};
						resolve(projectFn());
					};
				}),
		),
	);
	await act(async () => editor.read().setTitleFn("new-item-water"));
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = editor.read().saveFn();
	});
	await vi.waitFor(() => expect(state.replaceResource).toHaveBeenCalledOnce());
	await act(async () => editor.read().setTitleFn("another-item-water"));
	expect(editor.read().title).toBe("new-item-water");
	await act(async () => {
		finish();
		expect(await saving).toBe(true);
	});
	expect(projectFn().resources.some(({ uid }) => uid === "item-water")).toBe(true);
	expect(state.navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			params: {
				projectId: "project",
				resourceUid: "item-water",
			},
		}),
	);
});

it.each([
	"typed",
	"defect",
] as const)("discards only ordinary errors from a stale %s command", async (kind) => {
	const editor = await mountEditor();
	let fail!: () => void;
	const failWrite = () =>
		new Promise<never>((_resolve, reject) => {
			fail = () =>
				reject(
					kind === "typed"
						? new ProjectRepositoryError({
								operation: "replace-resource",
								message: "stale revision",
							})
						: new Error("write defect"),
				);
		});
	state.replaceResource.mockImplementation(() =>
		kind === "typed"
			? EffectModule.tryPromise({
					try: failWrite,
					catch: (cause) => {
						if (!(cause instanceof ProjectRepositoryError)) throw cause;
						return cause;
					},
				})
			: EffectModule.promise(failWrite),
	);
	await act(async () => editor.read().setTitleFn("new-item-water"));
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = editor.read().saveFn();
	});
	await vi.waitFor(() => expect(state.replaceResource).toHaveBeenCalledOnce());
	await act(async () => sessionFn().discardFn());
	const completion = act(async () => {
		fail();
		expect(await saving).toBe(false);
	});
	if (kind === "typed") {
		await completion;
		expect(editor.read().error).toBeUndefined();
		expect(editor.read().title).toBe("item-water");
		expect(editor.read().dirty).toBe(false);
	} else {
		await expect(completion).rejects.toHaveProperty("reasons.0._tag", "Die");
	}
	expect(state.navigate).not.toHaveBeenCalled();
});

it("discards the artwork draft before navigating without persisting a rename or image", async () => {
	const editor = await mountEditor();
	await act(async () => {
		editor.read().setTitleFn("renamed-item-water");
		editor.read().setFileFn(
			new File([], "replacement.png", {
				type: "image/png",
			}),
		);
	});
	expect(editor.read().dirty).toBe(true);
	await act(async () => editor.read().discardFn());
	expect(editor.read().dirty).toBe(false);
	expect(editor.read().title).toBe("item-water");
	expect(editor.read().file).toBeUndefined();
	expect(sessionFn().isDirtyFn()).toBe(false);
	expect(state.replaceResource).not.toHaveBeenCalled();
	expect(state.navigate).toHaveBeenCalledWith({
		from: "/desktop/studio/$projectId",
		to: "./artwork/$resourceUid/detail/overview",
		params: {
			projectId: "project",
			resourceUid: "item-water",
		},
		search: {
			filter: "all",
			query: "",
		},
		replace: true,
	});
});

it("follows refreshed titles while pristine and discards a draft to the latest canonical title", async () => {
	const editor = await mountEditor();
	const refreshTitle = (title: string) => {
		state.project = {
			...projectFn(),
			resources: projectFn().resources.map((resource) =>
				resource.uid === "item-water"
					? {
							...resource,
							title,
						}
					: resource,
			),
		};
	};
	editor.renders.length = 0;
	await act(async () => {
		refreshTitle("Fresh water");
		editor.rerender();
	});
	expect(editor.renders[0]).toEqual({
		title: "Fresh water",
		dirty: false,
	});
	expect(editor.read().title).toBe("Fresh water");
	expect(editor.read().dirty).toBe(false);
	await act(async () => editor.read().setTitleFn("Draft"));
	await act(async () => {
		refreshTitle("Latest water");
		editor.rerender();
	});
	expect(editor.read().title).toBe("Draft");
	await act(async () => editor.read().discardFn());
	expect(editor.read().title).toBe("Latest water");
	expect(editor.read().dirty).toBe(false);
	expect(state.replaceResource).not.toHaveBeenCalled();
});

it("retires a departed resource draft instead of carrying or resurrecting it through entity changes", async () => {
	const editor = await mountEditor();
	await act(async () => {
		editor.read().setTitleFn("Local water");
		editor.read().setFileFn(
			new File([], "replacement.png", {
				type: "image/png",
			}),
		);
	});
	const current = projectFn();
	state.project = {
		...current,
		resources: [
			...current.resources,
			{
				uid: "other",
				title: "Other artwork",
				type: "artwork",
				version: "1",
				size: 1,
			},
		],
	};
	await act(async () => editor.rerender("other"));
	expect(editor.read().title).toBe("Other artwork");
	expect(editor.read().file).toBeUndefined();
	expect(editor.read().dirty).toBe(false);
	await act(async () => editor.rerender());
	expect(editor.read().title).toBe("item-water");
	expect(editor.read().file).toBeUndefined();
	expect(editor.read().dirty).toBe(false);
	expect(state.replaceResource).not.toHaveBeenCalled();
});
