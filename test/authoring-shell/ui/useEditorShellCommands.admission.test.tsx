// @vitest-environment jsdom

import { act } from "react";
import { expect, it, vi } from "vitest";
import { awaitIdleFn, gateFn, owner, renderFn } from "./useEditorShellCommands.test/fixture";

it.each([
	"draft decision",
	"project writes",
	"host handoff",
] as const)("keeps the first Exit intent when retained Back repeats during %s", async (stage) => {
	const writes = gateFn();
	const host = gateFn();
	awaitIdleFn.mockImplementation(() => writes.promise);
	const leaveFn = vi.fn(() => host.promise);
	const { button, readCommandsFn } = await renderFn({
		dirty: stage === "draft decision",
		leaveFn,
	});
	const { closeFn, backFn } = readCommandsFn().exit;
	try {
		await act(async () => closeFn());
		if (stage === "draft decision")
			await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		else await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		if (stage === "host handoff") {
			await act(async () => writes.resolveFn());
			await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledOnce());
		}
		await act(async () => backFn());
		if (stage === "draft decision") await act(async () => owner.decideFn("discard"));
		await act(async () => writes.resolveFn());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalled());
		expect(leaveFn).toHaveBeenCalledExactlyOnceWith("exit", expect.any(AbortSignal));
		expect(awaitIdleFn).toHaveBeenCalledOnce();
		expect(button.disabled).toBe(true);
	} finally {
		await act(async () => {
			await owner.decideFn("cancel");
			writes.resolveFn();
			host.resolveFn();
		});
	}
	await vi.waitFor(() => expect(button.disabled).toBe(false));
});

it("admits only the first same-tick Back or Exit before React publishes pending", async () => {
	const writes = gateFn();
	awaitIdleFn.mockImplementation(() => writes.promise);
	const leaveFn = vi.fn(async () => undefined);
	const { readCommandsFn } = await renderFn({
		leaveFn,
	});
	const { backFn, closeFn } = readCommandsFn().exit;
	try {
		await act(async () => {
			backFn();
			closeFn();
			backFn();
		});
		await act(async () => writes.resolveFn());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalled());
		expect(leaveFn).toHaveBeenCalledExactlyOnceWith("back", expect.any(AbortSignal));
		expect(awaitIdleFn).toHaveBeenCalledOnce();
	} finally {
		await act(async () => writes.resolveFn());
	}
});
