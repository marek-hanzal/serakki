// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { act } from "react";

import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const state = vi.hoisted(() => ({
	saveFx: vi.fn(),
}));
vi.mock("~studio/studio-build/fx/saveStudioBuildFx", () => ({
	saveStudioBuildFx: state.saveFx,
}));
import { artifact, createHostFn, mountActionsFn } from "./BuildActions.lifecycle.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let host: Awaited<ReturnType<typeof createHostFn>>;
let probe: Awaited<ReturnType<typeof mountActionsFn>> | undefined;
const directory = {
	name: "selected",
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: This lifecycle fixture passes native handle identity to a mocked save operation; no filesystem methods are used.
} as FileSystemDirectoryHandle;
const pickerFn = vi.fn(async () => directory);
beforeAll(async () => {
	host = await createHostFn();
});
beforeEach(async () => {
	pickerFn.mockClear();
	vi.stubGlobal("showDirectoryPicker", pickerFn);
	await host.resetFn();
});
afterEach(async () => {
	await probe?.closeFn();
	probe = undefined;
	vi.unstubAllGlobals();
});
afterAll(() => RendererRuntime.dispose());

it.each([
	"artifact replacement",
	"unmount",
] as const)(
	"retires Save callbacks after %s without reviving them when the original artifact returns",
	async (retirement) => {
		probe = await mountActionsFn();
		const f = probe;
		const old = f.readFn();
		await act(async () => {
			f.invalidateBuildFn();
			old.save.saveArtifactFn();
		});
		expect(pickerFn).not.toHaveBeenCalled();
		const next =
			retirement === "artifact replacement"
				? {
						...artifact,
						contentHash: "c".repeat(64),
					}
				: undefined;
		await f.renderFn(next, retirement !== "unmount");
		await act(async () => {
			old.save.saveArtifactFn();
		});
		expect(host.saveFx).not.toHaveBeenCalled();
		expect(pickerFn).not.toHaveBeenCalled();
		await f.renderFn(artifact);
		await act(async () => {
			old.save.saveArtifactFn();
		});
		expect(host.saveFx).not.toHaveBeenCalled();
		await act(async () => {
			f.readFn().save.saveArtifactFn();
		});
		expect(pickerFn).toHaveBeenCalledTimes(1);
		expect(host.saveFx).toHaveBeenCalledTimes(1);
		expect(host.saveFx.mock.calls[0]?.[0].artifact).toBe(artifact);
	},
);

it("joins retired Save settlement while a fresh export starts independently", async () => {
	const release = Deferred.makeUnsafe<void>();
	const exportSettled = vi.fn();
	host.saveFx.mockImplementation((request) =>
		Effect.tryPromise(async () => {
			request.onProgressFn({
				completed: 0,
				total: 3,
				file: "media.avif",
			});
			await new Promise<void>((resolve) => {
				if (request.signal.aborted) resolve();
				else
					request.signal.addEventListener("abort", () => resolve(), {
						once: true,
					});
			});
			await Effect.runPromise(Deferred.await(release));
			exportSettled();
		}),
	);
	probe = await mountActionsFn();
	const f = probe;
	try {
		const initial = f.readFn();
		await act(async () => {
			initial.save.saveArtifactFn();
			initial.save.saveArtifactFn();
		});
		await act(async () => {});
		expect(host.saveFx).toHaveBeenCalledTimes(1);
		expect(pickerFn).toHaveBeenCalledTimes(1);
		const request = host.saveFx.mock.calls[0]?.[0];
		if (request === undefined) throw new Error("Missing Save request");
		expect(request.signal.aborted).toBe(false);
		await f.renderFn(undefined, false);
		expect(request.signal.aborted).toBe(true);
		expect(initial.save.savePendingFn()).toBe(true);
		await f.renderFn({
			...artifact,
			contentHash: "c".repeat(64),
		});
		expect(f.readFn().save.savePending).toBe(false);
		expect(exportSettled).not.toHaveBeenCalled();
		await act(async () => {
			request.onProgressFn({
				completed: 3,
				total: 3,
				file: "retired",
			});
			Effect.runSync(Deferred.succeed(release, undefined));
		});
		await vi.waitFor(() => {
			expect(exportSettled).toHaveBeenCalledTimes(1);
		});
		expect(initial.save.savePendingFn()).toBe(false);
		expect(f.readFn().save.saveState).toEqual({
			type: "idle",
		});
	} finally {
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
	}
});
