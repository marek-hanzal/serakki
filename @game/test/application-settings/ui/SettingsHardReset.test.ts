// @vitest-environment jsdom
import { Effect } from "effect";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { act, createElement, type ReactNode } from "react";
import { RouterProvider } from "@tanstack/react-router";
import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import { SettingsHardResetAtom } from "~/application-settings/atom/SettingsHardResetAtom";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { renderSettings } from "./Settings.test/fixture";

let currentClickFn: () => void;
// Retain the exact DOM callback without reaching into React's private event storage.
vi.mock("~/ui/ui/Button", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/ui/ui/Button")>()),
}));
vi.mock("~/ui/ui/DangerButton", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/ui/ui/DangerButton")>()),
	DangerButton: (props: {
		readonly onClick: () => void;
		readonly disabled?: boolean;
		readonly children?: ReactNode;
	}) => {
		currentClickFn = props.onClick;
		return createElement("button", props);
	},
}));

const resetButtonFn = (container: HTMLElement) => {
	const button = container.querySelector<HTMLButtonElement>(
		'[data-ui="SettingsHardReset"] button',
	);
	if (!button) throw new Error("Missing reset control");
	return button;
};

describe("Settings hard reset admission", () => {
	it("consumes confirmation before a rejected reset and refuses its callback even after new consent", async () => {
		const { container, hardReset, registry } = await renderSettings([
			"/desktop/settings/dev",
		]);
		hardReset.mockRejectedValueOnce(new Error("Relaunch failed"));
		const button = resetButtonFn(container);
		await act(async () => button.click());
		const oldConfirmFn = currentClickFn;
		await act(async () => button.click());
		await vi.waitFor(() => expect(registry.get(SettingsHardResetAtom).kind).toBe("error"));
		await act(async () => oldConfirmFn());
		expect(registry.get(SettingsHardResetAtom).kind).toBe("error");
		expect(hardReset).toHaveBeenCalledOnce();
		await act(async () => button.click());
		await act(async () => oldConfirmFn());
		expect(registry.get(SettingsHardResetAtom).kind).toBe("error");
		expect(hardReset).toHaveBeenCalledOnce();
		await act(async () => button.click());
		await vi.waitFor(() => expect(hardReset).toHaveBeenCalledTimes(2));
	});

	it("retires an armed callback on unmount and requires fresh consent after remount", async () => {
		const { container, hardReset, registry, root, router } = await renderSettings([
			"/desktop/settings/dev",
		]);
		await act(async () => resetButtonFn(container).click());
		const oldConfirmFn = currentClickFn;
		await act(async () => root.render(null));
		await act(async () => oldConfirmFn());
		expect(registry.get(SettingsHardResetAtom).kind).toBe("idle");
		await act(async () =>
			root.render(
				createElement(RouterProvider, {
					router,
				}),
			),
		);
		await act(async () => oldConfirmFn());
		const button = resetButtonFn(container);
		await act(async () => button.click());
		expect(registry.get(SettingsHardResetAtom).kind).toBe("idle");
		expect(hardReset).not.toHaveBeenCalled();
		await act(async () => button.click());
		await vi.waitFor(() => expect(hardReset).toHaveBeenCalledOnce());
	});

	it("does not let an old unarmed callback confirm current consent", async () => {
		const { container, hardReset, registry } = await renderSettings([
			"/desktop/settings/dev",
		]);
		const armFn = currentClickFn;
		await act(async () => {
			armFn();
			armFn();
		});
		await act(async () => armFn());
		expect(registry.get(SettingsHardResetAtom).kind).toBe("idle");
		expect(hardReset).not.toHaveBeenCalled();
		await act(async () => resetButtonFn(container).click());
		await vi.waitFor(() => expect(hardReset).toHaveBeenCalledOnce());
	});

	it("refuses armed reset admission during accepted Back and another pending navigation", async () => {
		const navigation = Promise.withResolvers<void>();
		const loadingFn = vi.fn(() => navigation.promise);
		const { container, hardReset, registry, router } = await renderSettings(
			[
				"/desktop/settings/dev",
			],
			{
				beforeGameLoadFn: loadingFn,
			},
		);
		const leaving = Promise.withResolvers<void>();
		await act(async () => resetButtonFn(container).click());
		const confirmFn = currentClickFn;
		try {
			await act(async () => {
				registry.set(SettingsCommandAtom, {
					action: "exit",
					runFx: Effect.promise(() => leaving.promise),
				});
				confirmFn();
			});
			expect(registry.get(SettingsCommandAtom).kind).toBe("pending");
			expect(registry.get(SettingsHardResetAtom).kind).toBe("idle");
			expect(hardReset).not.toHaveBeenCalled();
		} finally {
			await act(async () => leaving.resolve());
		}
		await vi.waitFor(() => expect(registry.get(SettingsCommandAtom).kind).toBe("idle"));
		let departure: Promise<void> | undefined;
		try {
			await act(async () => {
				departure = router.navigate({
					to: "/desktop/game/$packageId",
					params: {
						packageId: "exact.package",
					},
				});
			});
			await vi.waitFor(() => expect(loadingFn).toHaveBeenCalledOnce());
			expect(router.state.status).toBe("pending");
			expect(resetButtonFn(container).disabled).toBe(true);
			await act(async () => {
				resetButtonFn(container).click();
				confirmFn();
			});
			expect(hardReset).not.toHaveBeenCalled();
			expect(registry.get(SettingsHardResetAtom).kind).toBe("idle");
		} finally {
			navigation.resolve();
			await act(async () => {
				await departure;
			});
		}
		expect(router.state.resolvedLocation?.pathname).toBe("/desktop/game/exact.package");
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
