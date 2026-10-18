// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { act } from "react";
import { match } from "ts-pattern";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import {
	artifact,
	createHostFn,
	descriptorFn,
	mountActionsFn,
} from "./BuildActions.lifecycle.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let host: Awaited<ReturnType<typeof createHostFn>>;
let probe: Awaited<ReturnType<typeof mountActionsFn>> | undefined;
beforeAll(async () => {
	host = await createHostFn();
});
beforeEach(async () => host.resetFn());
afterEach(async () => {
	await probe?.closeFn();
	probe = undefined;
});
afterAll(() => RendererRuntime.dispose());

it.each([
	"Refresh",
	"artifact replacement",
	"project replacement",
	"unmount",
] as const)(
	"retires Save/Install callbacks after %s without reviving them when the original artifact returns",
	async (retirement) => {
		probe = await mountActionsFn();
		const f = probe;
		const old = f.readFn();
		const next = match(retirement)
			.with("artifact replacement", () => ({
				...artifact,
				contentHash: "c".repeat(64),
			}))
			.with("project replacement", () => ({
				...artifact,
				projectId: "other-project",
			}))
			.otherwise(() => undefined);
		await f.renderFn(next, retirement !== "unmount");
		await act(async () => {
			old.save.saveArtifactFn?.();
			old.install.installArtifactFn();
		});
		expect({
			saves: host.saveFx.mock.calls.length,
			installs: host.installFx.mock.calls.length,
		}).toEqual({
			saves: 0,
			installs: 0,
		});
		await f.renderFn(artifact);
		await act(async () => {
			old.save.saveArtifactFn?.();
			old.install.installArtifactFn();
		});
		expect(host.saveFx).not.toHaveBeenCalled();
		expect(host.installFx).not.toHaveBeenCalled();
		await act(async () => {
			f.readFn().save.saveArtifactFn?.();
			f.readFn().install.installArtifactFn();
		});
		expect(host.saveFx).toHaveBeenCalledExactlyOnceWith(artifact);
		expect(host.installFx).toHaveBeenCalledTimes(1);
	},
);

it("retires major confirmation with its artifact instead of reviving it after Refresh", async () => {
	await host.resetFn([
		descriptorFn(),
	]);
	probe = await mountActionsFn();
	const f = probe;
	await act(async () => f.readFn().install.installArtifactFn());
	const old = f.readFn().install;
	expect(old.installConfirmation).toBeDefined();
	await f.renderFn();
	await f.renderFn(artifact);
	expect(f.readFn().install.installConfirmation).toBeUndefined();
	await act(async () => old.confirmInstallFn());
	expect(host.installFx).not.toHaveBeenCalled();
});

it("rejects retained confirm/cancel from an earlier dialog for the same artifact", async () => {
	await host.resetFn([
		descriptorFn(),
	]);
	probe = await mountActionsFn();
	const f = probe;
	await act(async () => f.readFn().install.installArtifactFn());
	const first = f.readFn().install;
	await act(async () => first.cancelInstallFn());
	await act(async () => f.readFn().install.installArtifactFn());
	const second = f.readFn().install;
	expect(second.installConfirmation).toBeDefined();
	await act(async () => {
		first.cancelInstallFn();
		first.confirmInstallFn();
	});
	expect(f.readFn().install.installConfirmation).toBe(second.installConfirmation);
	expect(host.installFx).not.toHaveBeenCalled();
	await act(async () => second.confirmInstallFn());
	await vi.waitFor(() => expect(host.installFx).toHaveBeenCalledTimes(1));
});

it("settles admitted export/install after retirement without publishing their result into the successor artifact", async () => {
	await host.resetFn([
		descriptorFn(),
	]);
	const release = Deferred.makeUnsafe<void>();
	const exportSettled = vi.fn();
	const installSettled = vi.fn();
	host.saveFx.mockImplementation(() =>
		Deferred.await(release).pipe(
			Effect.andThen(
				Effect.sync(() => {
					exportSettled();
					return true;
				}),
			),
			Effect.uninterruptible,
		),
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
			initial.save.saveArtifactFn?.();
			initial.save.saveArtifactFn?.();
			initial.install.installArtifactFn();
		});
		const confirmation = f.readFn().install;
		await act(async () => {
			confirmation.confirmInstallFn();
			confirmation.confirmInstallFn();
			confirmation.cancelInstallFn();
		});
		expect(host.saveFx).toHaveBeenCalledTimes(1);
		expect(host.installFx).toHaveBeenCalledTimes(1);
		expect(f.readFn().install.installConfirmation).toBe(confirmation.installConfirmation);
		await f.renderFn(undefined, false);
		await f.renderFn({
			...artifact,
			contentHash: "c".repeat(64),
		});
		expect(f.readFn().save.savePending).toBe(false);
		expect(f.readFn().install.installPending).toBe(false);
		expect(exportSettled).not.toHaveBeenCalled();
		expect(installSettled).not.toHaveBeenCalled();
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
		await vi.waitFor(() => {
			expect(exportSettled).toHaveBeenCalledTimes(1);
			expect(installSettled).toHaveBeenCalledTimes(1);
		});
		expect(f.readFn().install.installedPackageId).toBeUndefined();
		expect(f.readFn().install.installConfirmation).toBeUndefined();
	} finally {
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
	}
});
