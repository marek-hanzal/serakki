// @vitest-environment jsdom
import {
	callbacks,
	installedCli,
	missingCli,
	missingCompletion,
	mountCliFn,
	readCallbackFn,
} from "./SettingsCli.lifecycle.test/fixture";
import { Effect } from "effect";
import { act } from "react";
import { beforeAll, afterAll, beforeEach, it, expect, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { CliCommandAtom } from "~/application-settings/atom/CliCommandAtom";
import { CompletionCommandAtom } from "~/application-settings/atom/CompletionCommandAtom";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";

const kinds = [
	"cli",
	"completion",
] as const;
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
beforeEach(() => callbacks.clear());

it.each(kinds)("retires %s mutation callbacks after Dev leave and remount", async (kind) => {
	const f = await mountCliFn();
	await vi.waitFor(() => expect(f.registry.get(CompletionCommandAtom).kind).toBe("ready"));
	const oldFn = readCallbackFn(kind);
	const mutateFn = kind === "cli" ? f.cliUninstall : f.completionUninstall;
	await act(async () => {
		await f.router.navigate({
			to: "/desktop/settings/common",
		});
		oldFn();
	});
	await act(async () => {
		await f.router.navigate({
			to: "/desktop/settings/dev",
		});
		oldFn();
	});
	expect(mutateFn).not.toHaveBeenCalled();
	await act(async () => readCallbackFn(kind)());
	await vi.waitFor(() => expect(mutateFn).toHaveBeenCalledOnce());
});

it.each(kinds)("rejects %s mutation synchronously during accepted Back", async (kind) => {
	const f = await mountCliFn();
	await vi.waitFor(() => expect(f.registry.get(CompletionCommandAtom).kind).toBe("ready"));
	const oldFn = readCallbackFn(kind);
	const mutateFn = kind === "cli" ? f.cliUninstall : f.completionUninstall;
	const leaving = Promise.withResolvers<void>();
	try {
		await act(async () => {
			f.registry.set(SettingsCommandAtom, {
				action: "exit",
				runFx: Effect.promise(() => leaving.promise),
			});
			oldFn();
		});
		expect(f.registry.get(SettingsCommandAtom).kind).toBe("pending");
		expect(mutateFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => leaving.resolve());
	}
});

it.each(kinds)("does not let old %s Replace consent act on a new conflict record", async (kind) => {
	const f = await mountCliFn({
		cliStatus:
			kind === "cli"
				? {
						type: "conflict",
						commandPath: "/tmp/serakki-cli",
						replaceable: true,
						message: "First conflict",
					}
				: installedCli,
		completionStatus:
			kind === "completion"
				? {
						type: "conflict",
						shell: "zsh",
						completionPath: "/tmp/_serakki-cli",
						replaceable: true,
						message: "First conflict",
					}
				: missingCompletion,
	});
	await vi.waitFor(() => expect(f.registry.get(CompletionCommandAtom).kind).toBe("ready"));
	const oldFn = readCallbackFn(kind);
	const replaceFn = kind === "cli" ? f.cliReplace : f.completionReplace;
	if (kind === "cli")
		f.cliReplace.mockResolvedValueOnce({
			type: "conflict",
			commandPath: "/tmp/serakki-cli",
			replaceable: true,
			message: "New conflict",
		});
	else
		f.completionReplace.mockResolvedValueOnce({
			type: "conflict",
			shell: "zsh",
			completionPath: "/tmp/_serakki-cli",
			replaceable: true,
			message: "New conflict",
		});
	await act(async () => {
		if (kind === "cli") f.registry.set(CliCommandAtom, "replace");
		else f.registry.set(CompletionCommandAtom, "replace");
	});
	await vi.waitFor(() => expect(replaceFn).toHaveBeenCalledOnce());
	await act(async () => oldFn());
	expect(replaceFn).toHaveBeenCalledOnce();
	await act(async () => readCallbackFn(kind)());
	await vi.waitFor(() => expect(replaceFn).toHaveBeenCalledTimes(2));
});

it.each(kinds)(
	"retains accepted %s install across remount and permits a fresh retry after rejection",
	async (kind) => {
		const f = await mountCliFn({
			cliStatus: kind === "cli" ? missingCli : installedCli,
			completionStatus: missingCompletion,
		});
		await vi.waitFor(() => expect(f.registry.get(CompletionCommandAtom).kind).toBe("ready"));
		const saving = Promise.withResolvers<never>();
		void saving.promise.catch(() => {});
		const installFn = kind === "cli" ? f.cliInstall : f.completionInstall;
		installFn.mockReturnValueOnce(saving.promise);
		const readStateFn = () =>
			kind === "cli" ? f.registry.get(CliCommandAtom) : f.registry.get(CompletionCommandAtom);
		try {
			await act(async () => {
				readCallbackFn(kind)();
				readCallbackFn(kind)();
			});
			await vi.waitFor(() => expect(installFn).toHaveBeenCalledOnce());
			await act(async () => {
				await f.router.navigate({
					to: "/desktop/settings/common",
				});
			});
			expect(readStateFn().kind).toBe("pending");
			await act(async () => {
				await f.router.navigate({
					to: "/desktop/settings/dev",
				});
				readCallbackFn(kind)();
			});
			expect(installFn).toHaveBeenCalledOnce();
			await act(async () => saving.reject(new Error("Install rejected")));
			await vi.waitFor(() => expect(readStateFn().kind).toBe("error"));
			await act(async () => readCallbackFn(kind)());
			await vi.waitFor(() => expect(installFn).toHaveBeenCalledTimes(2));
			await vi.waitFor(() => expect(readStateFn().kind).toBe("ready"));
		} finally {
			saving.reject(new Error("Release test installation"));
		}
	},
);

it("refuses old completion Repair after CLI removal and admits fresh cleanup without CLI", async () => {
	const f = await mountCliFn({
		completionStatus: {
			type: "repairable",
			completionPath: "/tmp/_serakki-cli",
			shell: "zsh",
			message: "Repair completion",
		},
	});
	await vi.waitFor(() => expect(f.registry.get(CompletionCommandAtom).kind).toBe("ready"));
	const oldRepairFn = readCallbackFn("completion");
	await act(async () => {
		f.registry.set(CliCommandAtom, "uninstall");
	});
	await vi.waitFor(() =>
		expect(f.registry.get(CliCommandAtom)).toMatchObject({
			status: missingCli,
		}),
	);
	await act(async () => oldRepairFn());
	expect(f.completionInstall).not.toHaveBeenCalled();
	expect(f.completionUninstall).not.toHaveBeenCalled();
	await act(async () => readCallbackFn("completion")());
	await vi.waitFor(() => expect(f.completionUninstall).toHaveBeenCalledOnce());
});

it("refuses completion Install before a pending CLI uninstall settles", async () => {
	const f = await mountCliFn({
		completionStatus: missingCompletion,
	});
	await vi.waitFor(() => expect(f.registry.get(CompletionCommandAtom).kind).toBe("ready"));
	const oldInstallFn = readCallbackFn("completion");
	const uninstalling = Promise.withResolvers<typeof missingCli>();
	f.cliUninstall.mockReturnValueOnce(uninstalling.promise);
	try {
		await act(async () => {
			f.registry.set(CliCommandAtom, "uninstall");
			oldInstallFn();
		});
		expect(f.registry.get(CliCommandAtom).kind).toBe("pending");
		expect(f.completionInstall).not.toHaveBeenCalled();
	} finally {
		await act(async () => uninstalling.resolve(missingCli));
	}
});
