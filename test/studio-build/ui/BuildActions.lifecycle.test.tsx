// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { act } from "react";

import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const state = vi.hoisted(() => ({
	saveFx: vi.fn(),
}));
vi.mock("~/studio-build/fx/saveStudioBuildFx", () => ({
	saveStudioBuildFx: state.saveFx,
}));
import {
	artifact,
	createHostFn,
	descriptorFn,
	mountActionsFn,
} from "./BuildActions.lifecycle.test/fixture";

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
	"retires Save/Install callbacks after %s without reviving them when the original artifact returns",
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
			old.install.installArtifactFn();
		});
		expect({
			saves: host.saveFx.mock.calls.length,
			installs: host.installFx.mock.calls.length,
		}).toEqual({
			saves: 0,
			installs: 0,
		});
		expect(pickerFn).not.toHaveBeenCalled();
		await f.renderFn(artifact);
		await act(async () => {
			old.save.saveArtifactFn();
			old.install.installArtifactFn();
		});
		expect(host.saveFx).not.toHaveBeenCalled();
		expect(host.installFx).not.toHaveBeenCalled();
		await act(async () => {
			f.readFn().save.saveArtifactFn();
			f.readFn().install.installArtifactFn();
		});
		expect(pickerFn).toHaveBeenCalledTimes(1);
		expect(host.saveFx).toHaveBeenCalledTimes(1);
		expect(host.saveFx.mock.calls[0]?.[0].artifact).toBe(artifact);
		expect(host.installFx).toHaveBeenCalledTimes(1);
	},
);

it("rereads availability on entry and focus, accepting an older copy and reoffering Install after removal", async () => {
	probe = await mountActionsFn();
	const f = probe;
	const old = f.readFn().install;
	expect(old.installAvailable).toBe(true);
	host.setGamesFn([
		descriptorFn(),
	]);
	await f.renderFn(undefined, false);
	await f.renderFn(artifact);
	expect(f.readFn().install.installAvailable).toBe(false);
	expect(f.readFn().install.installedPackageId).toBe(artifact.projectId);
	await act(async () => old.installArtifactFn());
	expect(host.installFx).not.toHaveBeenCalled();

	const present = f.readFn().install;
	host.setGamesFn([]);
	await act(async () => window.dispatchEvent(new Event("focus")));
	expect(f.readFn().install.installedPackageId).toBeUndefined();
	expect(f.readFn().install.installAvailable).toBe(true);
	const missing = f.readFn().install;
	host.setGamesFn([
		descriptorFn(),
	]);
	await act(async () => window.dispatchEvent(new Event("focus")));
	await act(async () => missing.installArtifactFn());
	expect(host.installFx).not.toHaveBeenCalled();
	expect(f.readFn().install.installAvailable).toBe(false);
	host.setGamesFn([]);
	await act(async () => window.dispatchEvent(new Event("focus")));
	await act(async () => f.readFn().install.installArtifactFn());
	expect(host.installFx).toHaveBeenCalledOnce();
	expect(f.readFn().install.installAvailable).toBe(false);
	expect(f.readFn().install.installedPackageId).toBe(artifact.projectId);
	await act(async () => present.installArtifactFn());
	expect(host.installFx).toHaveBeenCalledOnce();

	host.setGamesFn([]);
	await act(async () => window.dispatchEvent(new Event("focus")));
	expect(f.readFn().install.installAvailable).toBe(true);
	expect(f.readFn().install.installedPackageId).toBeUndefined();
});

it("joins retired Save/Install settlement while the successor observes only authoritative catalog availability", async () => {
	const release = Deferred.makeUnsafe<void>();
	const exportSettled = vi.fn();
	const installSettled = vi.fn();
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
			return {
				directory: "retired-save",
				files: 3,
			};
		}),
	);
	host.installFx.mockImplementation(() =>
		Deferred.await(release).pipe(
			Effect.andThen(
				Effect.sync(() => {
					installSettled();
					return descriptorFn("2.0");
				}),
			),
		),
	);
	probe = await mountActionsFn();
	const f = probe;
	try {
		const initial = f.readFn();
		await act(async () => {
			initial.save.saveArtifactFn();
			initial.save.saveArtifactFn();
			initial.install.installArtifactFn();
		});
		await act(async () => {
			initial.install.installArtifactFn();
		});
		expect(host.saveFx).toHaveBeenCalledTimes(1);
		expect(pickerFn).toHaveBeenCalledTimes(1);
		const request = host.saveFx.mock.calls[0]?.[0];
		if (request === undefined) throw new Error("Missing Save request");
		expect(request.signal.aborted).toBe(false);
		expect(host.installFx).toHaveBeenCalledTimes(1);
		await f.renderFn(undefined, false);
		expect(request.signal.aborted).toBe(true);
		expect(initial.save.savePendingFn()).toBe(true);
		await f.renderFn({
			...artifact,
			contentHash: "c".repeat(64),
		});
		expect(f.readFn().save.savePending).toBe(false);
		expect(f.readFn().install.installPending).toBe(false);
		expect(exportSettled).not.toHaveBeenCalled();
		expect(installSettled).not.toHaveBeenCalled();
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
			expect(installSettled).toHaveBeenCalledTimes(1);
		});
		expect(initial.save.savePendingFn()).toBe(false);
		expect(f.readFn().save.saveState).toEqual({
			type: "idle",
		});
		expect(f.readFn().install.installedPackageId).toBe(artifact.projectId);
		expect(f.readFn().install.installAvailable).toBe(false);
	} finally {
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
	}
});
