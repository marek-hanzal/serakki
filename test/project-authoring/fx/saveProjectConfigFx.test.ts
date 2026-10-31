import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	createTestRendererRuntime,
	UnavailableStudioProjectRepository,
} from "~test/support/createTestRendererRuntime";

const createProject = (revision = 0): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
});

it("rejects a stale form before validation or write and does not publish a fake revision", async () => {
	const replaceConfigFx = vi.fn<ProjectRepository.Service["replaceConfigFx"]>();
	const onCommittedFn = vi.fn(async () => undefined);
	const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unused Game resource."),
		studioProjectRepository: {
			...UnavailableStudioProjectRepository,
			readProjectFx: () => Effect.succeed(createProject(1)),
			replaceConfigFx,
		},
	});
	const projectAtom = StudioProjectAtom("project");
	const releaseFn = atomRegistry.mount(projectAtom);
	atomRegistry.set(projectAtom, {
		project: createProject(1),
	});
	try {
		await expect(
			rendererRuntime.runPromise(
				saveProjectConfigFx({
					config: {
						...studioTestPayload.config,
						meta: {
							...studioTestPayload.config.meta,
							title: "Stale edit",
						},
					},
					expectedRevision: 0,
					projectId: "project",
					onCommittedFn,
				}),
			),
		).rejects.toMatchObject({
			reason: "revision-conflict",
		});
		expect(replaceConfigFx).not.toHaveBeenCalled();
		expect(onCommittedFn).not.toHaveBeenCalled();
		expect(atomRegistry.get(projectAtom)?.revision).toBe(1);
		expect(atomRegistry.get(projectAtom)?.config.meta.title).toBe(
			studioTestPayload.config.meta.title,
		);
	} finally {
		releaseFn();
		await rendererRuntime.dispose();
		atomRegistry.dispose();
	}
});

it.each([
	false,
	true,
])(
	"publishes an accepted config after failed return or navigation exclusion (blocked: %s)",
	async (navigationBlocked) => {
		const original = createProject();
		const config = {
			...studioTestPayload.config,
			meta: {
				...studioTestPayload.config.meta,
				title: "Committed title",
			},
		};
		const { resources: _resources, ...saved } = createProject(1);
		let blocked = false;
		const replaceConfigFx = vi.fn<ProjectRepository.Service["replaceConfigFx"]>(() =>
			Effect.sync(() => {
				blocked = navigationBlocked;
				return {
					...saved,
					previousRevision: 0,
					title: config.meta.title,
					config: prepareGameConfigFn(config),
				};
			}),
		);
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
			studioProjectRepository: {
				...UnavailableStudioProjectRepository,
				readProjectFx: () => Effect.succeed(original),
				replaceConfigFx,
			},
		});
		const projectAtom = StudioProjectAtom("project");
		const releaseFn = atomRegistry.mount(projectAtom);
		atomRegistry.set(projectAtom, {
			project: original,
		});
		const returnFailure = new Error("Return navigation failed after commit.");
		const onCommittedFn = vi.fn(async () => {
			expect(replaceConfigFx).toHaveBeenCalledOnce();
			expect(atomRegistry.get(projectAtom)?.revision).toBe(0);
			throw returnFailure;
		});
		try {
			const admission = rendererRuntime.runSync(ProjectWriteAdmission);
			const exit = await rendererRuntime.runPromiseExit(
				saveProjectConfigFx({
					config,
					expectedRevision: 0,
					projectId: "project",
					onCommittedFn,
				}).pipe(
					Effect.provideService(ProjectWriteAdmission, {
						...admission,
						isNavigationBlockedFn: () => blocked,
					}),
				),
			);
			expect(replaceConfigFx).toHaveBeenCalledOnce();
			expect(onCommittedFn).toHaveBeenCalledTimes(navigationBlocked ? 0 : 1);
			expect(Exit.isSuccess(exit)).toBe(navigationBlocked);
			if (Exit.isFailure(exit)) expect(Cause.squash(exit.cause)).toBe(returnFailure);
			expect(atomRegistry.get(projectAtom)?.revision).toBe(1);
			expect(atomRegistry.get(projectAtom)?.config.meta.title).toBe("Committed title");
		} finally {
			releaseFn();
			await rendererRuntime.dispose();
			atomRegistry.dispose();
		}
	},
);
