import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EditorServiceStatusAtom } from "~/project-authoring/atom/EditorServiceStatusAtom";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createTestEditorProjectHostFx } from "~test/support/fx/createTestEditorProjectHostFx";
import { refreshEditorServiceStatusFx } from "~/project-authoring/fx/refreshEditorServiceStatusFx";

const EditorServiceReadinessTimeoutMs = 2_000;

afterEach(() => {
	vi.useRealTimers();
	Reflect.deleteProperty(window, "serakki");
});

describe("refreshEditorServiceStatusFx", () => {
	it("retains a readiness publication made before the React consumer mounts", async () => {
		const status = {
			type: "ready" as const,
		};
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				editor: {
					statusFn: () => Promise.resolve(status),
				},
			},
		});
		const registry = AtomRegistry.make({
			defaultIdleTTL: 10,
		});
		await Effect.runPromise(
			refreshEditorServiceStatusFx.pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(
					EditorProjectHost,
					Effect.runSync(
						createTestEditorProjectHostFx(() => readTestRendererApiFn().editor),
					),
				),
			),
		);

		await new Promise((resolve) => setTimeout(resolve, 30));

		expect(registry.get(EditorServiceStatusAtom)).toEqual(status);
		registry.dispose();
	});

	it("publishes unavailable when status IPC never settles", async () => {
		vi.useFakeTimers();
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				editor: {
					statusFn: () => new Promise(() => undefined),
				},
			},
		});
		const registry = AtomRegistry.make();
		const statusPromise = Effect.runPromise(
			refreshEditorServiceStatusFx.pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(
					EditorProjectHost,
					Effect.runSync(
						createTestEditorProjectHostFx(() => readTestRendererApiFn().editor),
					),
				),
			),
		);

		await vi.advanceTimersByTimeAsync(EditorServiceReadinessTimeoutMs);

		const status = await statusPromise;
		expect(status).toEqual({
			type: "unavailable",
			message: "The editor service did not respond.",
		});
		expect(registry.get(EditorServiceStatusAtom)).toEqual(status);
		registry.dispose();
	});

	it("publishes unavailable and succeeds when status IPC rejects", async () => {
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				editor: {
					statusFn: () => Promise.reject(new Error("IPC unavailable")),
				},
			},
		});
		const registry = AtomRegistry.make();
		const status = await Effect.runPromise(
			refreshEditorServiceStatusFx.pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(
					EditorProjectHost,
					Effect.runSync(
						createTestEditorProjectHostFx(() => readTestRendererApiFn().editor),
					),
				),
			),
		);
		expect(status).toEqual({
			type: "unavailable",
			message: "The editor service did not respond.",
		});
		expect(registry.get(EditorServiceStatusAtom)).toEqual(status);
		registry.dispose();
	});
});

it("admits a core-only Editor without native health integration", async () => {
	const registry = AtomRegistry.make();
	try {
		const status = await Effect.runPromise(
			refreshEditorServiceStatusFx.pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			),
		);
		expect(status.type).toBe("ready");
		expect(registry.get(EditorServiceStatusAtom)).toEqual(status);
	} finally {
		registry.dispose();
	}
});
