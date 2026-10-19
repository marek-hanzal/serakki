// @vitest-environment jsdom
import { mountIdentityRenameFn } from "./useProjectIdentityRenameController.test/fixture";
import { act } from "react";
import { expect, it, vi } from "vitest";
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const exportButtonFn = (host: HTMLElement) => {
	const button = host.querySelector<HTMLButtonElement>('[data-ui="EditorProjectExport"]');
	if (button === null) throw new Error("Missing Export.");
	return button;
};
it.each([
	"exit",
	"refresh",
] as const)(
	"does not open Export's destination picker after %s claims admission",
	async (action) => {
		const f = await mountIdentityRenameFn();
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		try {
			await act(async () => {
				if (action === "exit") f.exitFn();
				else f.refreshFn();
				exportButtonFn(f.host).click();
			});
			expect(f.exportJsonDirectoryFn).not.toHaveBeenCalled();
			await act(async () => {
				gate.resolve();
				await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			});
		} finally {
			gate.resolve();
			await f.unmountFn();
		}
	},
);
it("rejects the previous rendered project and gives a fresh snapshot its own same-tick Export claim", async () => {
	const f = await mountIdentityRenameFn();
	const result = Promise.withResolvers<void>();
	f.exportJsonDirectoryFn.mockImplementation(async () => {
		await result.promise;
		return {
			type: "success",
			value: null,
		};
	});
	try {
		await act(async () => {
			f.replaceProjectFn({
				...f.project,
			});
			exportButtonFn(f.host).click();
		});
		expect(f.exportJsonDirectoryFn).not.toHaveBeenCalled();
		await act(async () => {
			exportButtonFn(f.host).click();
			exportButtonFn(f.host).click();
		});
		expect(f.exportJsonDirectoryFn).toHaveBeenCalledOnce();
	} finally {
		await act(async () => result.resolve());
		await f.unmountFn();
	}
});
it("settles an accepted Export without replaying its failure into a refreshed project's controls", async () => {
	const f = await mountIdentityRenameFn();
	const result = Promise.withResolvers<void>();
	f.exportJsonDirectoryFn.mockImplementation(async () => {
		await result.promise;
		return {
			type: "failure",
			error: {
				operation: "export-json-directory",
				message: "Export failed.",
			},
		};
	});
	try {
		await act(async () => exportButtonFn(f.host).click());
		await act(async () => f.refreshFn());
		await vi.waitFor(() => expect(f.refreshProjectFn).toHaveBeenCalled());
		await act(async () => result.resolve());
		expect(f.host.querySelector('[data-ui="EditorProjectExportError"]')).toBeNull();
		expect(f.exportJsonDirectoryFn).toHaveBeenCalledOnce();
	} finally {
		result.resolve();
		await f.unmountFn();
	}
});

it("retains a typed export failure for retry and clears it while a canceled native retry settles", async () => {
	const f = await mountIdentityRenameFn();
	try {
		f.exportJsonDirectoryFn.mockResolvedValueOnce({
			type: "failure",
			error: {
				operation: "export-json-directory",
				message: "The export folder must be outside the open Editor project.",
			},
		});
		await act(async () => exportButtonFn(f.host).click());
		expect(f.host.querySelector('[data-ui="EditorProjectExportError"]')?.textContent).toBe(
			"The export folder must be outside the open Editor project.",
		);
		const retry = Promise.withResolvers<void>();
		f.exportJsonDirectoryFn.mockImplementationOnce(async () => {
			await retry.promise;
			return {
				type: "success",
				value: null,
			};
		});
		await act(async () => exportButtonFn(f.host).click());
		expect(exportButtonFn(f.host).disabled).toBe(true);
		expect(f.host.querySelector('[data-ui="EditorProjectExportError"]')).toBeNull();
		await act(async () => retry.resolve());
		expect(exportButtonFn(f.host).disabled).toBe(false);
		expect(f.host.querySelector('[data-ui="EditorProjectExportError"]')).toBeNull();
	} finally {
		await f.unmountFn();
	}
});

it("retains one native Export claim across ordinary publication and Refresh while clearing only stale presentation", async () => {
	const f = await mountIdentityRenameFn();
	const gate = Promise.withResolvers<void>();
	f.exportJsonDirectoryFn.mockImplementationOnce(async () => {
		await gate.promise;
		return {
			type: "success",
			value: null,
		};
	});
	try {
		await act(async () => exportButtonFn(f.host).click());
		await act(async () =>
			f.replaceProjectFn({
				...f.project,
				revision: 3,
			}),
		);
		expect(exportButtonFn(f.host).disabled).toBe(true);
		await act(async () => exportButtonFn(f.host).click());
		await act(async () => f.refreshFn());
		await vi.waitFor(() => expect(f.admission.isNavigationBlockedFn()).toBe(false));
		expect(exportButtonFn(f.host).disabled).toBe(true);
		await act(async () => exportButtonFn(f.host).click());
		expect(f.exportJsonDirectoryFn).toHaveBeenCalledOnce();
		await act(async () => gate.resolve());
		expect(exportButtonFn(f.host).disabled).toBe(false);
	} finally {
		await act(async () => gate.resolve());
		await f.unmountFn();
	}
});
