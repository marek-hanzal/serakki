import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	acquired: 0,
	released: 0,
}));

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect, Layer, ManagedRuntime } = await import("effect");
	const { ProjectRepository } = await import("~/project-authoring/service/ProjectRepository");
	const { UnavailableEditorProjectRepository } = await import(
		"~test/support/createTestRendererRuntime"
	);
	return {
		RendererRuntime: ManagedRuntime.make(
			Layer.effect(
				ProjectRepository,
				Effect.acquireRelease(
					Effect.sync(() => {
						state.acquired += 1;
						return UnavailableEditorProjectRepository;
					}),
					() =>
						Effect.sync(() => {
							state.released += 1;
						}),
				),
			),
		),
	};
});

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";

const publishedAtom = Atom.make<ProjectRepositoryService | undefined>(undefined);
const commandAtom = RendererCommandRuntime.fn(() =>
	Effect.gen(function* () {
		const repository = yield* ProjectRepository;
		const registry = yield* AtomRegistry.AtomRegistry;
		yield* Atom.set(publishedAtom, repository);
		return {
			repository,
			registry,
		};
	}),
);
const registries: AtomRegistry.AtomRegistry[] = [];

afterEach(async () => {
	for (const registry of registries.splice(0)) registry.dispose();
	await RendererRuntime.dispose();
});

describe("Renderer command Context boundary", () => {
	it("defers process acquisition, publishes through the active registry and leaves process release to its root", async () => {
		expect(state.acquired).toBe(0);
		const first = AtomRegistry.make();
		const second = AtomRegistry.make();
		registries.push(first, second);
		const unmounts = [];
		let firstRepository: ProjectRepositoryService | undefined;
		for (const registry of registries) {
			unmounts.push(registry.mount(commandAtom), registry.mount(publishedAtom));
			registry.set(commandAtom, undefined);
			const result = await Effect.runPromise(
				AtomRegistry.getResult(registry, commandAtom, {
					suspendOnWaiting: true,
				}),
			);
			expect(result.registry).toBe(registry);
			expect(registry.get(publishedAtom)).toBe(result.repository);
			if (firstRepository === undefined) firstRepository = result.repository;
			else expect(result.repository).toBe(firstRepository);
		}
		expect(state.acquired).toBe(1);
		for (const unmountFn of unmounts) unmountFn();
		for (const registry of registries.splice(0)) registry.dispose();
		expect(state.released).toBe(0);
		await RendererRuntime.dispose();
		expect(state.released).toBe(1);
	});
});
