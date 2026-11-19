import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { refreshStudioServiceStatusFx } from "~studio/project-authoring/fx/refreshStudioServiceStatusFx";

const StudioServiceReadinessTimeoutMs = 2_000;

afterEach(() => {
	vi.useRealTimers();
	Reflect.deleteProperty(window, "serakkiStudio");
});

describe("refreshStudioServiceStatusFx", () => {
	it("returns host readiness for Studio route admission", async () => {
		const status = {
			type: "ready" as const,
		};
		Object.defineProperty(window, "serakkiStudio", {
			configurable: true,
			value: {
				studio: {
					statusFn: () => Promise.resolve(status),
				},
			},
		});
		const result = await Effect.runPromise(
			refreshStudioServiceStatusFx.pipe(
				Effect.provideService(
					StudioProjectHost,
					Effect.runSync(
						createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
					),
				),
			),
		);

		expect(result).toEqual(status);
	});

	it("returns unavailable when the host status request never settles", async () => {
		vi.useFakeTimers();
		Object.defineProperty(window, "serakkiStudio", {
			configurable: true,
			value: {
				studio: {
					statusFn: () => new Promise(() => undefined),
				},
			},
		});
		const statusPromise = Effect.runPromise(
			refreshStudioServiceStatusFx.pipe(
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
		expect(status).toMatchObject({
			type: "unavailable",
		});
	});
});
