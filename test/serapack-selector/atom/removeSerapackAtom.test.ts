import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { UnusedSerapackStorage } from "~test/support/UnusedSerapackStorage";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask, useAtomSet } from "@effect/atom-react";
import { Deferred, Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import { SerapackCatalogOwnerAtom } from "~/serapack-catalog/atom/SerapackCatalogOwnerAtom";
import { createSerapackCatalogFx } from "~/serapack-catalog/fx/createSerapackCatalogFx";
import { removeSerapackAtom } from "~/serapack-selector/atom/removeSerapackAtom";

// Feature lifecycle is registry-local here; process supervision has its owning regression suite.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const registries: AtomRegistry.AtomRegistry[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	document.body.replaceChildren();
});

describe("removeSerapackAtom", () => {
	it("settles the official React promise mode for success and domain failure", async () => {
		const failure = new Error("remove failed");
		let fail = false;
		const catalog = Effect.runSync(
			createSerapackCatalogFx({
				listFx: Effect.succeed([]),
				removeFx: () => (fail ? Effect.fail(failure) : Effect.void),
			}).pipe(Effect.provideService(SerapackStorage, UnusedSerapackStorage)),
		);
		const selectedSerapackCatalog0 = catalog;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(Layer.succeed(SerapackCatalog, selectedSerapackCatalog0)).pipe(
						Layer.provideMerge(Reactivity.layer),
					),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.set(SerapackCatalogOwnerAtom, {
			...selectedSerapackCatalog0,
			removeFx: () => Effect.die("UI projection must not own catalog mutations."),
		});
		let remove = async (_packageId: string): Promise<void> => undefined;
		const Probe = () => {
			remove = useAtomSet(removeSerapackAtom, {
				mode: "promise",
			});
			return null;
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(Probe),
				),
			);
		});

		await expect(remove("package:one")).resolves.toBeUndefined();
		fail = true;
		await expect(remove("package:two")).rejects.toThrow("remove failed");
	});

	it("does not interrupt overlapping command work before the catalog Semaphore orders it", async () => {
		const firstStarted = Effect.runSync(Deferred.make<void>());
		const releaseFirst = Effect.runSync(Deferred.make<void>());
		const secondStarted = Effect.runSync(Deferred.make<void>());
		const releaseSecond = Effect.runSync(Deferred.make<void>());
		const attempts: string[] = [];
		let interruptions = 0;
		const catalog = Effect.runSync(
			createSerapackCatalogFx({
				listFx: Effect.succeed([]),
				removeFx: (packageId) =>
					Effect.gen(function* () {
						attempts.push(packageId);
						if (packageId === "package:first") {
							yield* Deferred.succeed(firstStarted, undefined);
							yield* Deferred.await(releaseFirst);
							return;
						}
						yield* Deferred.succeed(secondStarted, undefined);
						yield* Deferred.await(releaseSecond);
					}).pipe(
						Effect.onInterrupt(() =>
							Effect.sync(() => {
								interruptions += 1;
							}),
						),
					),
			}).pipe(Effect.provideService(SerapackStorage, UnusedSerapackStorage)),
		);
		const selectedSerapackCatalog1 = catalog;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(Layer.succeed(SerapackCatalog, selectedSerapackCatalog1)).pipe(
						Layer.provideMerge(Reactivity.layer),
					),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.set(SerapackCatalogOwnerAtom, selectedSerapackCatalog1);
		let remove = async (_packageId: string): Promise<void> => undefined;
		const Probe = () => {
			remove = useAtomSet(removeSerapackAtom, {
				mode: "promise",
			});
			return null;
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(Probe),
				),
			);
		});

		const first = remove("package:first");
		await Effect.runPromise(Deferred.await(firstStarted));
		const second = remove("package:second");
		await Promise.resolve();
		expect(attempts).toEqual([
			"package:first",
		]);
		Effect.runSync(Deferred.succeed(releaseFirst, undefined));
		await Effect.runPromise(Deferred.await(secondStarted));
		Effect.runSync(Deferred.succeed(releaseSecond, undefined));
		await expect(
			Promise.all([
				first,
				second,
			]),
		).resolves.toEqual([
			undefined,
			undefined,
		]);
		expect(interruptions).toBe(0);
		expect(attempts).toEqual([
			"package:first",
			"package:second",
		]);
	});

	it("lets an acquired durable catalog mutation converge after registry disposal", async () => {
		const removeStarted = Effect.runSync(Deferred.make<void>());
		const releaseRemove = Effect.runSync(Deferred.make<void>());
		let interruptions = 0;
		const catalog = Effect.runSync(
			createSerapackCatalogFx({
				listFx: Effect.succeed([]),
				removeFx: () =>
					Deferred.succeed(removeStarted, undefined).pipe(
						Effect.andThen(Deferred.await(releaseRemove)),
						Effect.onInterrupt(() =>
							Effect.sync(() => {
								interruptions += 1;
							}),
						),
					),
			}).pipe(Effect.provideService(SerapackStorage, UnusedSerapackStorage)),
		);
		const selectedSerapackCatalog2 = catalog;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(Layer.succeed(SerapackCatalog, selectedSerapackCatalog2)).pipe(
						Layer.provideMerge(Reactivity.layer),
					),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.set(SerapackCatalogOwnerAtom, selectedSerapackCatalog2);
		registry.mount(removeSerapackAtom);
		registry.set(removeSerapackAtom, "package:durable");
		await Effect.runPromise(Deferred.await(removeStarted));

		registry.dispose();
		Effect.runSync(Deferred.succeed(releaseRemove, undefined));
		await vi.waitFor(() =>
			expect(Effect.runSync(SubscriptionRef.get(catalog.state))).toEqual({
				type: "ready",
				serapacks: [],
			}),
		);
		expect(interruptions).toBe(0);
	});
});
