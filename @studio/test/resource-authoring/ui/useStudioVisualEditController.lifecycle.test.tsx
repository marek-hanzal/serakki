// @vitest-environment jsdom
// long-file: 437 lines; one controller suite whose hoisted mock state is shared by its module mocks, renderer-runtime mock and Probe harness across three draft lifecycle scenarios.
import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect as EffectModule } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

import type {
	ProjectRepository as ProjectRepositoryContext,
	ProjectRepository,
} from "~studio/project-authoring/service/ProjectRepository";
import type { StudioBoardGameResource as StudioBoardGameResourceContext } from "~studio/studio-board/service/StudioBoardGameResource";
import type { StudioResourceFiles as StudioResourceFilesContext } from "~studio/resource-authoring/service/StudioResourceFiles";
import type { ProjectWriteAdmission as ProjectWriteAdmissionContext } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { UnavailableStudioProjectRepository } from "~test/support/layer/TestRendererLayer";
import type { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	let session: useStudioUnsavedChangesRegistration.Props | undefined;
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

// These scenarios isolate draft persistence from routed form admission.
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: (target: object, replace: boolean) =>
			state.navigate({
				...target,
				replace,
			}),
	}),
}));

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => state.project,
}));

vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => "blob:resource",
}));

vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: (session: typeof state.session) => {
		state.session = session;
	},
}));

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { ProjectRepository } = await import(
		"~studio/project-authoring/service/ProjectRepository"
	);
	const { ProjectWriteAdmission } = await import(
		"~studio/project-authoring/service/ProjectWriteAdmission"
	);
	const { createProjectWriteAdmissionFx } = await import(
		"~studio/project-authoring/fx/createProjectWriteAdmissionFx"
	);
	const { StudioResourceFiles } = await import(
		"~studio/resource-authoring/service/StudioResourceFiles"
	);
	const { createTestStudioResourceReplacementFx } = await import(
		"~test/support/fx/createTestStudioResourceReplacementFx"
	);
	const { StudioBoardGameResource } = await import(
		"~studio/studio-board/service/StudioBoardGameResource"
	);
	const { createStudioBoardGameResourceFx } = await import(
		"~studio/studio-board/fx/createStudioBoardGameResourceFx"
	);
	const board = Effect.runSync(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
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
		createTestStudioResourceReplacementFx(
			(file) => readTestRendererApiFn().file.readPathFn(file),
			(props) => repository.replaceResourceFx(props),
		),
	);
	const admission = Effect.runSync(createProjectWriteAdmissionFx);
	const repository = {
		...UnavailableStudioProjectRepository,
		readProjectFx: () => Effect.succeed(projectFn()),
		replaceResourceFx: (...args: ReadonlyArray<unknown>) => state.replaceResource(...args),
	} satisfies ProjectRepository.Service;
	const provideRepositoryFn = (
		effect: EffectModule.Effect<
			unknown,
			unknown,
			| ProjectRepositoryContext
			| ProjectWriteAdmissionContext
			| StudioResourceFilesContext
			| StudioBoardGameResourceContext
		>,
	) =>
		effect.pipe(
			Effect.provideService(ProjectRepository, repository),
			Effect.provideService(ProjectWriteAdmission, admission),
			Effect.provideService(StudioResourceFiles, resourceFiles),
			Effect.provideService(StudioBoardGameResource, board),
		);
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) => effect,
			contextEffect: provideRepositoryFn(
				Effect.context<
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| StudioResourceFilesContext
					| StudioBoardGameResourceContext
				>(),
			),
			runPromise: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| StudioResourceFilesContext
					| StudioBoardGameResourceContext
				>,
			) => Effect.runPromise(provideRepositoryFn(effect)),
			runPromiseExit: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| StudioResourceFilesContext
					| StudioBoardGameResourceContext
				>,
			) => Effect.runPromiseExit(provideRepositoryFn(effect)),
			runSync: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| ProjectWriteAdmissionContext
					| StudioResourceFilesContext
					| StudioBoardGameResourceContext
				>,
			) => Effect.runSync(provideRepositoryFn(effect)),
		},
	};
});

import { useStudioVisualEditController } from "~studio/resource-authoring/ui/useStudioVisualEditController";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
const Uids = {
	other: 6013,
};

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const projectFn = (): ProjectPayloadSchema.Type => {
	if (state.project === undefined) throw new Error("Expected a mounted project.");
	return state.project;
};

const sessionFn = (): useStudioUnsavedChangesRegistration.Props => {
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

const mountStudio = async () => {
	state.project = {
		projectId: "project",
		title: studioTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 2,
		revision: 3,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: studioTestResources,
	};
	state.replaceResource.mockImplementation(() => EffectModule.succeed(projectFn()));
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	let controller!: useStudioVisualEditController.Output;
	const Probe = ({
		resourceUid = StudioTestUids.waterArtwork,
	}: {
		readonly resourceUid?: number;
	}) => {
		controller = useStudioVisualEditController({
			type: "artwork",
			filter: "all",
			query: "",
			resourceUid,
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
				createElement(
					StudioEntryProvider,
					{
						value: "/studio/$projectId",
					},
					createElement(Probe),
				),
			),
		),
	);
	return {
		read: () => controller,
		rerender: (resourceUid: number = StudioTestUids.waterArtwork) =>
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(
						StudioEntryProvider,
						{
							value: "/studio/$projectId",
						},
						createElement(Probe, {
							resourceUid,
						}),
					),
				),
			),
		unmount: () => root.render(null),
	};
};

it("keeps an admitted title edit fixed while preserving identity", async () => {
	const studio = await mountStudio();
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
	await act(async () => studio.read().setTitleFn("new-item-water"));
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = studio.read().saveFn();
	});
	await vi.waitFor(() => expect(state.replaceResource).toHaveBeenCalledOnce());
	await act(async () => studio.read().setTitleFn("another-item-water"));
	expect(studio.read().title).toBe("new-item-water");
	await act(async () => {
		finish();
		expect(await saving).toBe(true);
	});
	expect(projectFn().resources.some(({ uid }) => uid === StudioTestUids.waterArtwork)).toBe(true);
	expect(state.navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			params: {
				projectId: "project",
				resourceUid: StudioTestUids.waterArtwork,
			},
		}),
	);
});

it.each([
	"typed",
	"defect",
] as const)("discards only ordinary errors from a stale %s command", async (kind) => {
	const studio = await mountStudio();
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
	await act(async () => studio.read().setTitleFn("new-item-water"));
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = studio.read().saveFn();
	});
	await vi.waitFor(() => expect(state.replaceResource).toHaveBeenCalledOnce());
	await act(async () => sessionFn().discardFn());
	const completion = act(async () => {
		fail();
		expect(await saving).toBe(false);
	});
	if (kind === "typed") {
		await completion;
		expect(studio.read().error).toBeUndefined();
		expect(studio.read().title).toBe("item-water");
		expect(studio.read().dirty).toBe(false);
	} else {
		await expect(completion).rejects.toHaveProperty("reasons.0._tag", "Die");
	}
	expect(state.navigate).not.toHaveBeenCalled();
});

it("retires a departed resource draft instead of carrying or resurrecting it through entity changes", async () => {
	const studio = await mountStudio();
	await act(async () => {
		studio.read().setTitleFn("Local water");
		studio.read().setFileFn(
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
				uid: Uids.other,
				title: "Other artwork",
				type: "artwork",
				version: "1",
				size: 1,
			},
		],
	};
	await act(async () => studio.rerender(Uids.other));
	expect(studio.read().title).toBe("Other artwork");
	expect(studio.read().file).toBeUndefined();
	expect(studio.read().dirty).toBe(false);
	await act(async () => studio.rerender());
	expect(studio.read().title).toBe("item-water");
	expect(studio.read().file).toBeUndefined();
	expect(studio.read().dirty).toBe(false);
	expect(state.replaceResource).not.toHaveBeenCalled();
});
