import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createMyStudioProjectIconAtomFn } from "~/my/atom/createMyStudioProjectIconAtomFn";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

it("keeps each catalog receipt's exact icon version leased until its card retires", async () => {
	const memory = Effect.runSync(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const base = await Effect.runPromise(
		createFreshProjectFx("icon-project").pipe(Effect.provideService(ProjectRepository, memory)),
	);
	let project = {
		...base,
		config: {
			...base.config,
			resources: {
				...base.config.resources,
				icon: "icon",
			},
		},
		resources: [
			...base.resources,
			{
				uid: "icon",
				type: "artwork" as const,
				title: "Project icon",
				size: 1,
				version: "v1",
			},
		],
	};
	const closedFn = vi.fn();
	const readUrlFn = vi.fn(
		(identity: ProjectResourceUrls.Identity) =>
			`blob:${identity.resourceUid}-${identity.version}`,
	);
	const layer = Layer.mergeAll(
		Layer.succeed(ProjectRepository, {
			...memory,
			readProjectFx: () => Effect.succeed(project),
		}),
		Layer.succeed(ProjectResourceUrls, {
			openSessionFx: Effect.acquireRelease(
				Effect.succeed({
					readUrlFn,
				}),
				() => Effect.sync(closedFn),
			),
		}),
	);
	await Effect.runPromise(RendererRuntime.installFx(layer));
	const registry = AtomRegistry.make({
		initialValues: [
			[
				RendererCommandRuntime.layer,
				layer,
			],
		],
		defaultIdleTTL: 1,
	});
	const candidate = {
		type: "valid",
		ownership: "managed",
		project: base,
	} satisfies ProjectCandidateSchema.Type;
	const before = createMyStudioProjectIconAtomFn(candidate);
	const unmountBeforeFn = registry.mount(before);
	let unmountAfterFn = () => {};
	try {
		const oldUrl = await Effect.runPromise(
			Atom.getResult(before, {
				suspendOnWaiting: true,
			}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
		);
		expect(oldUrl).toBe("blob:icon-v1");
		project = {
			...project,
			resources: project.resources.map((resource) =>
				resource.uid === "icon"
					? {
							...resource,
							version: "v2",
						}
					: resource,
			),
		};
		const after = createMyStudioProjectIconAtomFn({
			...candidate,
			project: {
				...base,
			},
		});
		unmountAfterFn = registry.mount(after);
		const newUrl = await Effect.runPromise(
			Atom.getResult(after, {
				suspendOnWaiting: true,
			}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
		);
		expect(newUrl).toBe("blob:icon-v2");
		expect(closedFn).not.toHaveBeenCalled();
		expect(readUrlFn.mock.calls).toEqual([
			[
				{
					projectId: "icon-project",
					resourceUid: "icon",
					version: "v1",
				},
			],
			[
				{
					projectId: "icon-project",
					resourceUid: "icon",
					version: "v2",
				},
			],
		]);
		unmountBeforeFn();
		await vi.waitFor(() => expect(closedFn).toHaveBeenCalledOnce());
		expect(registry.get(after)).toMatchObject({
			_tag: "Success",
			value: "blob:icon-v2",
		});
		unmountAfterFn();
		await vi.waitFor(() => expect(closedFn).toHaveBeenCalledTimes(2));
	} finally {
		unmountBeforeFn();
		unmountAfterFn();
		registry.dispose();
		await RendererRuntime.dispose();
	}
});
