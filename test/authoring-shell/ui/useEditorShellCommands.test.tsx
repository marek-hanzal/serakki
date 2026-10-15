// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import {
	admission,
	awaitIdleFn,
	gateFn,
	owner,
	renderFn,
} from "./useEditorShellCommands.test/fixture";

describe("Editor shell host leave", () => {
	it("holds the selected host leave until project writes settle without native services", async () => {
		const writes = gateFn();
		const host = gateFn();
		awaitIdleFn.mockImplementationOnce(() => writes.promise);
		const leaveFn = vi.fn(() => host.promise);
		const { button } = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		expect(leaveFn).not.toHaveBeenCalled();
		expect(button.disabled).toBe(true);
		await act(async () => writes.resolveFn());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledOnce());
		expect(leaveFn).toHaveBeenCalledWith("exit", expect.any(AbortSignal));
		expect(button.disabled).toBe(true);
		await act(async () => host.resolveFn());
		await vi.waitFor(() => expect(button.disabled).toBe(false));
	});

	it("keeps a canceled dirty draft in the Editor without calling the host", async () => {
		const leaveFn = vi.fn(async () => undefined);
		const { button } = await renderFn({
			dirty: true,
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		await act(async () => owner.decideFn("cancel"));
		expect(awaitIdleFn).not.toHaveBeenCalled();
		expect(leaveFn).not.toHaveBeenCalled();
		expect(button.disabled).toBe(false);
	});

	it("lets a draft edited during write settlement cancel the final host handoff", async () => {
		const writes = gateFn();
		awaitIdleFn.mockImplementationOnce(() => writes.promise);
		const leaveFn = vi.fn(async () => undefined);
		const { button, editFn } = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		editFn();
		await act(async () => writes.resolveFn());
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		expect(leaveFn).not.toHaveBeenCalled();
		await act(async () => owner.decideFn("cancel"));
		expect(owner.getSnapshotFn().hasDirtySession).toBe(true);
		expect(leaveFn).not.toHaveBeenCalled();
		expect(button.disabled).toBe(false);
	});

	it.each([
		"save",
		"discard",
	] as const)(
		"joins work admitted by a late %s decision and checks drafts again before leaving",
		async (decision) => {
			const firstIdle = gateFn();
			const afterDecisionIdle = gateFn();
			const acceptedWriteFn = vi.fn();
			awaitIdleFn
				.mockImplementationOnce(() => firstIdle.promise)
				.mockImplementationOnce(() => afterDecisionIdle.promise);
			const leaveFn = vi.fn(async () => undefined);
			const { button, editFn, saveFn, discardFn } = await renderFn({
				leaveFn,
				onSaveFn: async () => {
					acceptedWriteFn();
				},
				onDiscardFn: acceptedWriteFn,
			});
			await act(async () => button.click());
			await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
			editFn();
			await act(async () => firstIdle.resolveFn());
			await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
			await act(async () => owner.decideFn(decision));
			await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledTimes(2));
			expect(acceptedWriteFn).toHaveBeenCalledOnce();
			expect(decision === "save" ? saveFn : discardFn).toHaveBeenCalledOnce();
			expect(leaveFn).not.toHaveBeenCalled();
			editFn();
			await act(async () => afterDecisionIdle.resolveFn());
			await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
			await act(async () => owner.decideFn("cancel"));
			expect(leaveFn).not.toHaveBeenCalled();
			expect(button.disabled).toBe(false);
		},
	);

	it("settles accepted writes after unmount without handing off the retired shell", async () => {
		const writes = gateFn();
		awaitIdleFn.mockImplementationOnce(() => writes.promise);
		const leaveFn = vi.fn(async () => undefined);
		const { button, unmountFn } = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		await act(async () => unmountFn());
		await act(async () => writes.resolveFn());
		expect(leaveFn).not.toHaveBeenCalled();
	});

	it("retires an old project handoff while the successor owns a separate pending exit", async () => {
		const oldWrites = gateFn();
		const successorWrites = gateFn();
		awaitIdleFn
			.mockImplementationOnce(() => oldWrites.promise)
			.mockImplementationOnce(() => successorWrites.promise);
		const leaveFn = vi.fn(async () => undefined);
		const { button, replaceProjectFn } = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		await act(async () => replaceProjectFn());
		expect(button.disabled).toBe(false);
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledTimes(2));
		await act(async () => oldWrites.resolveFn());
		expect(leaveFn).not.toHaveBeenCalled();
		expect(button.disabled).toBe(true);
		await act(async () => successorWrites.resolveFn());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledOnce());
		expect(button.disabled).toBe(false);
	});

	it("allows another exit after the selected host rejects leaving", async () => {
		const leaveFn = vi.fn(async () => undefined);
		leaveFn.mockRejectedValueOnce(new Error("Host could not leave."));
		const { button } = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledOnce());
		expect(button.disabled).toBe(false);
		await act(async () => button.click());
		await vi.waitFor(() => expect(leaveFn).toHaveBeenCalledTimes(2));
		expect(button.disabled).toBe(false);
	});

	it("rechecks replacement admission after write settlement before calling the host", async () => {
		const writes = gateFn();
		awaitIdleFn.mockImplementationOnce(() => writes.promise);
		const leaveFn = vi.fn(async () => undefined);
		const { button } = await renderFn({
			leaveFn,
		});
		await act(async () => button.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		const releaseFx = await Effect.runPromise(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		try {
			await act(async () => writes.resolveFn());
			await vi.waitFor(() => expect(button.disabled).toBe(false));
			expect(leaveFn).not.toHaveBeenCalled();
		} finally {
			Effect.runSync(releaseFx);
		}
	});
});
