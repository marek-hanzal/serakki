import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudioServiceStatusAtom } from "~/project-authoring/atom/StudioServiceStatusAtom";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { refreshStudioServiceStatusFx } from "~/project-authoring/fx/refreshStudioServiceStatusFx";

const StudioServiceReadinessTimeoutMs = 2_000;

afterEach(() => {
	vi.useRealTimers();
	Reflect.deleteProperty(window, "serakki");
});

describe("refreshStudioServiceStatusFx", () => {
	it("retains a readiness publication made before the React consumer mounts", async () => {
		const status = {
			type: "ready" as const,
		};
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				studio: {
					statusFn: () => Promise.resolve(status),
				},
			},
		});
		const registry = AtomRegistry.make({
			defaultIdleTTL: 10,
		});
		await Effect.runPromise(
			refreshStudioServiceStatusFx.pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(
					StudioProjectHost,
					Effect.runSync(
						createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
					),
				),
			),
		);

		await new Promise((resolve) => setTimeout(resolve, 30));

		expect(registry.get(StudioServiceStatusAtom)).toEqual(status);
		registry.dispose();
	});

	it("publishes unavailable when status IPC never settles", async () => {
		vi.useFakeTimers();
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				studio: {
					statusFn: () => new Promise(() => undefined),
				},
			},
		});
		const registry = AtomRegistry.make();
		const statusPromise = Effect.runPromise(
			refreshStudioServiceStatusFx.pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(
					StudioProjectHost,
					Effect.runSync(
						createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
					),
				),
			),
		);

		await vi.advanceTimersByTimeAsync(StudioServiceReadinessTimeoutMs);

		const status = await statusPromise;
		expect(status).toEqual({
			type: "unavailable",
			message: "The Studio service did not respond.",
		});
		expect(registry.get(StudioServiceStatusAtom)).toEqual(status);
		registry.dispose();
	});
});
