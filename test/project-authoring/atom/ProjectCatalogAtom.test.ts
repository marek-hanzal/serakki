import { Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogRemovalsAtom } from "~/project-authoring/atom/ProjectCatalogRemovalsAtom";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectRepository as ProjectRepositoryContext } from "~/project-authoring/service/ProjectRepository";

const source = vi.hoisted(() => {
	const build: {
		mode: "game" | "mini";
	} = {
		mode: "game",
	};
	return {
		build,
		listFx: vi.fn<
			() => Effect.Effect<ReadonlyArray<ProjectCandidateSchema.Type>, ProjectRepositoryError>
		>(),
	};
});
vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: source.build,
}));
vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { ProjectRepository } = await import("~/project-authoring/service/ProjectRepository");
	const { UnavailableStudioProjectRepository } = await import(
		"~test/support/createTestRendererRuntime"
	);
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.context<ProjectRepositoryContext>().pipe(
				Effect.provideService(ProjectRepository, {
					...UnavailableStudioProjectRepository,
					listProjectsFx: Effect.suspend(() => source.listFx()),
				}),
			),
		},
	};
});

const registries: AtomRegistry.AtomRegistry[] = [];
const registryFn = () => {
	const registry = AtomRegistry.make();
	registries.push(registry);
	return registry;
};
const readFn = (registry: AtomRegistry.AtomRegistry) =>
	Effect.runPromiseExit(
		Atom.getResult(ProjectCatalogAtom, {
			suspendOnWaiting: true,
		}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
	);
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
	source.build.mode = "game";
	source.listFx.mockReset();
});

describe("project catalog publication acknowledgement", () => {
	it("shares a preloaded listing across entries until explicit refresh requests a new snapshot", async () => {
		const initial: ReadonlyArray<ProjectCandidateSchema.Type> = [];
		const updated: ReadonlyArray<ProjectCandidateSchema.Type> = [
			{
				type: "invalid",
				root: "/new-project",
				title: "New project",
				validationError: "Broken",
			},
		];
		const firstRead = Promise.withResolvers<ReadonlyArray<ProjectCandidateSchema.Type>>();
		source.listFx
			.mockReturnValueOnce(Effect.promise(() => firstRead.promise))
			.mockReturnValue(Effect.succeed(updated));
		const registry = registryFn();
		const loadFn = () =>
			Effect.runPromise(
				loadProjectCatalogFx({
					refresh: false,
				}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
			);
		const preload = loadFn();
		await vi.waitFor(() => expect(source.listFx).toHaveBeenCalledOnce());
		const enter = loadFn();
		firstRead.resolve(initial);
		await Promise.all([
			preload,
			enter,
		]);
		const publication = registry.get(ProjectCatalogAtom);
		await loadFn();
		expect(registry.get(ProjectCatalogAtom)).toBe(publication);
		expect(source.listFx).toHaveBeenCalledOnce();

		registry.set(ProjectCatalogCommandAtom, {
			action: "refresh",
		});
		expect(Exit.isSuccess(await readFn(registry))).toBe(true);
		expect(
			Option.getOrThrow(AsyncResult.value(registry.get(ProjectCatalogAtom))).projects,
		).toBe(updated);
		await loadFn();
		expect(source.listFx).toHaveBeenCalledTimes(2);

		await Effect.runPromise(
			loadProjectCatalogFx().pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
		);
		expect(source.listFx).toHaveBeenCalledTimes(3);
	});

	it("acknowledges only removals captured before a successful read and retains later intent across failures", async () => {
		const projects: ReadonlyArray<ProjectCandidateSchema.Type> = [
			{
				type: "invalid",
				root: "/old-root",
				title: "Old project",
				validationError: "Broken",
			},
		];
		let finishOldFn: () => void = () => undefined;
		const oldRead = new Promise<void>((resolveFn) => {
			finishOldFn = resolveFn;
		});
		const reloadFailure = new ProjectRepositoryError({
			operation: "list-projects",
			message: "Reload failed",
		});
		source.listFx
			.mockReturnValueOnce(Effect.succeed(projects))
			.mockReturnValueOnce(Effect.promise(() => oldRead).pipe(Effect.as(projects)))
			.mockReturnValueOnce(Effect.fail(reloadFailure))
			.mockReturnValueOnce(Effect.fail(reloadFailure))
			.mockReturnValueOnce(Effect.succeed([]));
		const registry = registryFn();
		expect(Exit.isSuccess(await readFn(registry))).toBe(true);
		registry.set(ProjectCatalogAtom, {
			action: "refresh",
		});
		registry.get(ProjectCatalogAtom);
		await vi.waitFor(() => expect(source.listFx).toHaveBeenCalledTimes(2));
		registry.set(ProjectCatalogAtom, {
			action: "delete-project",
			projectId: "project-one",
		});
		finishOldFn();
		expect(Exit.isSuccess(await readFn(registry))).toBe(true);
		expect(registry.get(ProjectCatalogRemovalsAtom).deletedProjectIds.has("project-one")).toBe(
			true,
		);
		registry.set(ProjectCatalogAtom, {
			action: "refresh",
		});
		expect(Exit.isFailure(await readFn(registry))).toBe(true);
		registry.set(ProjectCatalogAtom, {
			action: "dismiss-invalid-project",
			root: "/old-root",
		});
		registry.set(ProjectCatalogAtom, {
			action: "refresh",
		});
		expect(Exit.isFailure(await readFn(registry))).toBe(true);
		expect(AsyncResult.isFailure(registry.get(ProjectCatalogAtom))).toBe(true);
		expect(
			Option.getOrUndefined(AsyncResult.value(registry.get(ProjectCatalogAtom)))?.projects,
		).toBe(projects);
		const removals = registry.get(ProjectCatalogRemovalsAtom);
		expect([
			...removals.deletedProjectIds,
		]).toEqual([
			"project-one",
		]);
		expect([
			...removals.dismissedProjectRoots,
		]).toEqual([
			"/old-root",
		]);
		registry.set(ProjectCatalogAtom, {
			action: "refresh",
		});
		expect(Exit.isSuccess(await readFn(registry))).toBe(true);
		expect(registry.get(ProjectCatalogRemovalsAtom).deletedProjectIds.size).toBe(0);
		expect(registry.get(ProjectCatalogRemovalsAtom).dismissedProjectRoots.size).toBe(0);
		expect(source.listFx).toHaveBeenCalledTimes(5);
	});

	it("does not acquire project discovery in Mini even for an explicit refresh", async () => {
		source.build.mode = "mini";
		const registry = registryFn();
		expect(await readFn(registry)).toMatchObject({
			_tag: "Success",
			value: {
				projects: [],
			},
		});
		registry.set(ProjectCatalogAtom, {
			action: "refresh",
		});
		expect(await readFn(registry)).toMatchObject({
			_tag: "Success",
			value: {
				projects: [],
			},
		});
		expect(source.listFx).not.toHaveBeenCalled();
	});
});
