// @vitest-environment jsdom
import { Effect } from "effect";
import { act, createElement, type ComponentProps } from "react";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { SettingsDiagnosticsCommandAtom } from "~/application-settings/atom/SettingsDiagnosticsCommandAtom";
import { SettingsUserDataCommandAtom } from "~/application-settings/atom/SettingsUserDataCommandAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { renderSettings } from "./Settings.test/fixture";

const callbacks = new Map<string, () => void>();
// Capture each real row's event callback while retaining its ordinary DOM binding.
vi.mock("~/application-settings/ui/SettingsOpenActionRow", async (importOriginal) => {
	const { SettingsOpenActionRow } =
		await importOriginal<typeof import("~/application-settings/ui/SettingsOpenActionRow")>();
	return {
		SettingsOpenActionRow: (props: ComponentProps<typeof SettingsOpenActionRow>) => {
			callbacks.set(props.dataUi, props.onClickFn);
			return createElement(SettingsOpenActionRow, props);
		},
	};
});
const readCallbackFn = (dataUi: string) => {
	const callback = callbacks.get(dataUi);
	if (callback === undefined) throw new Error(`Missing ${dataUi} row callback.`);
	return callback;
};
const directories = [
	{
		dataUi: "SettingsDiagnostics",
		atom: SettingsDiagnosticsCommandAtom,
		readOpenFn: (f: Awaited<ReturnType<typeof renderSettings>>) => f.openDiagnostics,
	},
	{
		dataUi: "SettingsUserData",
		atom: SettingsUserDataCommandAtom,
		readOpenFn: (f: Awaited<ReturnType<typeof renderSettings>>) => f.openUserData,
	},
];
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
beforeEach(() => callbacks.clear());

it.each(directories.slice(0, 1))(
	"retires $dataUi callbacks after leaving Dev and returning",
	async (directory) => {
		const f = await renderSettings([
			"/desktop/settings/dev",
		]);
		await vi.waitFor(() => expect(callbacks.has(directory.dataUi)).toBe(true));
		const oldOpenFn = readCallbackFn(directory.dataUi);
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/settings/common",
			});
			oldOpenFn();
		});
		expect(f.registry.get(directory.atom).kind).toBe("idle");
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/settings/dev",
			});
			oldOpenFn();
		});
		expect(f.registry.get(directory.atom).kind).toBe("idle");
		expect(directory.readOpenFn(f)).not.toHaveBeenCalled();
		await act(async () => readCallbackFn(directory.dataUi)());
		await vi.waitFor(() => expect(directory.readOpenFn(f)).toHaveBeenCalledOnce());
	},
);

it.each(directories.slice(1))(
	"refuses directory opens during accepted Back and another pending navigation",
	async (directory) => {
		const navigation = Promise.withResolvers<void>();
		const loadingFn = vi.fn(() => navigation.promise);
		const f = await renderSettings(
			[
				"/desktop/settings/dev",
			],
			{
				beforeGameLoadFn: loadingFn,
			},
		);
		await vi.waitFor(() => expect(callbacks.has(directory.dataUi)).toBe(true));
		const retained = directories.map((entry) => ({
			...entry,
			openFn: readCallbackFn(entry.dataUi),
		}));
		const openFn = readCallbackFn(directory.dataUi);
		const leaving = Promise.withResolvers<void>();
		try {
			await act(async () => {
				f.registry.set(SettingsCommandAtom, {
					action: "exit",
					runFx: Effect.promise(() => leaving.promise),
				});
				openFn();
			});
			expect(f.registry.get(SettingsCommandAtom).kind).toBe("pending");
			expect(f.registry.get(directory.atom).kind).toBe("idle");
			expect(directory.readOpenFn(f)).not.toHaveBeenCalled();
		} finally {
			await act(async () => leaving.resolve());
		}
		await vi.waitFor(() => expect(f.registry.get(SettingsCommandAtom).kind).toBe("idle"));
		let departure: Promise<void> | undefined;
		try {
			await act(async () => {
				departure = f.router.navigate({
					to: "/desktop/game/$packageId",
					params: {
						packageId: "exact.package",
					},
				});
			});
			await vi.waitFor(() => expect(loadingFn).toHaveBeenCalledOnce());
			expect(f.router.state.status).toBe("pending");
			for (const entry of retained) {
				const button = f.container.querySelector<HTMLButtonElement>(
					`[data-ui="${entry.dataUi}"] button`,
				);
				if (!button) throw new Error("Expected retained directory row.");
				expect(button.disabled).toBe(true);
				await act(async () => {
					button.click();
					entry.openFn();
				});
				expect(entry.readOpenFn(f)).not.toHaveBeenCalled();
				expect(f.registry.get(entry.atom).kind).toBe("idle");
			}
		} finally {
			navigation.resolve();
			await act(async () => {
				await departure;
			});
		}
		expect(f.router.state.resolvedLocation?.pathname).toBe("/desktop/game/exact.package");
	},
);

it.each(directories.slice(0, 1))(
	"settles accepted $dataUi across remount and allows a fresh retry after rejection",
	async (directory) => {
		const f = await renderSettings([
			"/desktop/settings/dev",
		]);
		await vi.waitFor(() => expect(callbacks.has(directory.dataUi)).toBe(true));
		const opened = Promise.withResolvers<void>();
		const rejection = new Error("Native folder open rejected");
		const openFn = directory.readOpenFn(f);
		openFn.mockReturnValueOnce(opened.promise);
		try {
			await act(async () => {
				readCallbackFn(directory.dataUi)();
				readCallbackFn(directory.dataUi)();
			});
			await vi.waitFor(() => expect(openFn).toHaveBeenCalledOnce());
			await act(async () => {
				await f.router.navigate({
					to: "/desktop/settings/common",
				});
			});
			expect(f.registry.get(directory.atom).kind).toBe("pending");
			await act(async () => {
				await f.router.navigate({
					to: "/desktop/settings/dev",
				});
				readCallbackFn(directory.dataUi)();
			});
			expect(openFn).toHaveBeenCalledOnce();
			await act(async () => opened.reject(rejection));
			await vi.waitFor(() =>
				expect(f.registry.get(directory.atom)).toEqual({
					kind: "error",
					error: rejection,
				}),
			);
			await act(async () => readCallbackFn(directory.dataUi)());
			await vi.waitFor(() => expect(openFn).toHaveBeenCalledTimes(2));
			await vi.waitFor(() => expect(f.registry.get(directory.atom).kind).toBe("idle"));
		} finally {
			opened.resolve();
		}
	},
);
