// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { MainMenuExitCommandAtom } from "~/launcher/atom/MainMenuExitCommandAtom";
import { ExportDiagnosticsAtom } from "~/application-diagnostics/atom/ExportDiagnosticsAtom";
import { mountMainMenuNavigationFn } from "./MainMenuNavigation.test/mountMainMenuNavigationFn";

// Registry commands remain real; process-wide supervision has its authoritative lower suite.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});

const buttonFn = (host: HTMLElement) => {
	const button = host.querySelector<HTMLButtonElement>('[data-action="export diagnostics"]');
	if (!button) throw new Error("Missing diagnostics export button.");
	return button;
};

it("blocks diagnostics in the same tick as Exit and after native close acknowledgment", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountMainMenuNavigationFn({
		requestCloseFx: Effect.promise(() => gate.promise),
		diagnosticsExportFx: Effect.succeed(false),
	});
	const button = buttonFn(f.host);
	try {
		await act(async () => {
			f.host.querySelector<HTMLButtonElement>('[data-action="exit serakki"]')?.click();
			button.click();
		});
		await vi.waitFor(() => expect(f.closeFn).toHaveBeenCalledOnce());
		expect(f.registry.get(MainMenuExitCommandAtom).kind).toBe("pending");
		expect(button.disabled).toBe(true);
		expect(f.exportFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.registry.get(MainMenuExitCommandAtom).kind).toBe("requested"));
	await act(async () => button.click());
	expect(button.disabled).toBe(true);
	expect(f.exportFn).not.toHaveBeenCalled();
});

it("does not admit export behind a competing native Router loader", async () => {
	const gate = Promise.withResolvers<void>();
	const beforeLoadFn = vi.fn(() => gate.promise);
	const f = await mountMainMenuNavigationFn({
		beforeLoadFn,
		diagnosticsExportFx: Effect.succeed(false),
	});
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/desktop/settings",
			});
		});
		await vi.waitFor(() => expect(beforeLoadFn).toHaveBeenCalledOnce());
		await act(async () => buttonFn(f.host).click());
		expect(f.exportFn).not.toHaveBeenCalled();
		expect(buttonFn(f.host).disabled).toBe(true);
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
});

it("uses the menu's pending navigation receipt and reopens export after cancellation", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountMainMenuNavigationFn({
		diagnosticsExportFx: Effect.succeed(false),
	});
	f.navigation.mockReturnValueOnce(gate.promise);
	try {
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "a",
					cancelable: true,
				}),
			);
			buttonFn(f.host).click();
		});
		expect(f.router.state.status).toBe("idle");
		expect(buttonFn(f.host).disabled).toBe(true);
		expect(f.exportFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => gate.resolve());
	}
	await act(async () => buttonFn(f.host).click());
	await vi.waitFor(() => expect(f.exportFn).toHaveBeenCalledOnce());
});

it("rejects the old lifecycle's export before React can replace its visible callback", async () => {
	const f = await mountMainMenuNavigationFn({
		diagnosticsExportFx: Effect.succeed(false),
	});
	const button = buttonFn(f.host);
	await act(async () => {
		f.registry.set(RendererLifecycleOwnerAtom, {
			...f.lifecycle,
		});
		button.click();
	});
	expect(f.exportFn).not.toHaveBeenCalled();
	await act(async () => buttonFn(f.host).click());
	await vi.waitFor(() => expect(f.exportFn).toHaveBeenCalledOnce());
});

it("retires retained export callbacks across departure and another menu visit, including registry disposal", async () => {
	const f = await mountMainMenuNavigationFn({
		diagnosticsExportFx: Effect.succeed(false),
	});
	const exportFn = f.readControllerFn().requestDiagnosticsExportFn;
	await act(async () =>
		f.navigateFn({
			to: "/desktop/settings",
		}),
	);
	await act(async () => exportFn());
	expect(f.exportFn).not.toHaveBeenCalled();
	await act(async () =>
		f.navigateFn({
			to: "/desktop/main-menu",
		}),
	);
	await act(async () => exportFn());
	expect(f.exportFn).not.toHaveBeenCalled();
	await act(async () => buttonFn(f.host).click());
	await vi.waitFor(() => expect(f.exportFn).toHaveBeenCalledOnce());
	await act(async () =>
		f.navigateFn({
			to: "/desktop/settings",
		}),
	);
	f.registry.dispose();
	expect(() => exportFn()).not.toThrow();
});

it("keeps accepted export settlement and cleanup in the canonical Atom across menu departure and remount", async () => {
	const gate = Promise.withResolvers<boolean>();
	const cleanupFn = vi.fn();
	const f = await mountMainMenuNavigationFn({
		diagnosticsExportFx: Effect.promise(() => gate.promise).pipe(
			Effect.ensuring(Effect.sync(cleanupFn)),
		),
	});
	await act(async () => buttonFn(f.host).click());
	await vi.waitFor(() => expect(f.exportFn).toHaveBeenCalledOnce());
	await act(async () =>
		f.navigateFn({
			to: "/desktop/settings",
		}),
	);
	expect(cleanupFn).not.toHaveBeenCalled();
	await act(async () =>
		f.navigateFn({
			to: "/desktop/main-menu",
		}),
	);
	expect(buttonFn(f.host).disabled).toBe(true);
	await act(async () => buttonFn(f.host).click());
	expect(f.exportFn).toHaveBeenCalledOnce();
	await act(async () => gate.resolve(true));
	await vi.waitFor(() => expect(cleanupFn).toHaveBeenCalledOnce());
	expect(f.registry.get(ExportDiagnosticsAtom).kind).toBe("idle");
	expect(buttonFn(f.host).disabled).toBe(false);
});

it("retains an accepted export's exact typed failure after departure without a second UI result owner", async () => {
	const gate = Promise.withResolvers<Effect.Effect<boolean, unknown>>();
	const failure = new Error("Native export refused");
	const f = await mountMainMenuNavigationFn({
		diagnosticsExportFx: Effect.promise(() => gate.promise).pipe(Effect.flatten),
	});
	await act(async () => buttonFn(f.host).click());
	await vi.waitFor(() => expect(f.exportFn).toHaveBeenCalledOnce());
	await act(async () =>
		f.navigateFn({
			to: "/desktop/settings",
		}),
	);
	await act(async () => gate.resolve(Effect.fail(failure)));
	await vi.waitFor(() => {
		const state = f.registry.get(ExportDiagnosticsAtom);
		if (state.kind !== "error") throw new Error("Export has not failed yet.");
		expect(state.error).toBe(failure);
	});
	await act(async () =>
		f.navigateFn({
			to: "/desktop/main-menu",
		}),
	);
	expect(f.host.textContent).toContain("Native export refused");
	expect(buttonFn(f.host).disabled).toBe(false);
});
