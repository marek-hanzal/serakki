// @vitest-environment jsdom

import { Cause } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import {
	catalog,
	catalogIdleFn,
	gateFn,
	removeFn,
	renderFn,
} from "./EditorProjectRecovery.test/fixture";

it("admits one recovery Back before React renders pending and throughout the host wait", async () => {
	const host = gateFn();
	const leaveFn = vi.fn(() => host.promise);
	const f = await renderFn({
		leaveFn,
	});
	const backFn = f.readBackFn();
	try {
		await act(async () => {
			backFn();
			backFn();
		});
		await act(async () => {
			backFn();
		});
		expect(leaveFn).toHaveBeenCalledExactlyOnceWith("back", expect.any(AbortSignal));
		expect(f.readButtonFn().disabled).toBe(true);
	} finally {
		await act(async () => host.resolve());
	}
	expect(f.readButtonFn().disabled).toBe(false);
});

it.each([
	"project",
	"A to B to A",
	"host",
	"unmount",
] as const)("rejects a retained recovery Back after %s retirement", async (retirement) => {
	const leaveFn = vi.fn(async () => undefined);
	const nextLeaveFn = vi.fn(async () => undefined);
	const f = await renderFn({
		leaveFn,
	});
	const backFn = f.readBackFn();
	if (retirement === "unmount") await f.unmountFn();
	else if (retirement === "host")
		await f.renderHostFn({
			leaveFn: nextLeaveFn,
		});
	else {
		await f.navigateFn("missing-b");
		if (retirement === "A to B to A") await f.navigateFn("missing-a");
	}
	await act(async () => {
		backFn();
	});
	expect(leaveFn).not.toHaveBeenCalled();
	expect(nextLeaveFn).not.toHaveBeenCalled();
	if (retirement !== "unmount") {
		await act(async () => {
			f.readBackFn()();
		});
		expect(retirement === "host" ? nextLeaveFn : leaveFn).toHaveBeenCalledOnce();
	}
});

it("keeps an active host failure exact and allows recovery Back to retry", async () => {
	const cause = Cause.combine(Cause.fail(new Error("Host rejected")), Cause.die("Host defect"));
	const errorFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const leaveFn = vi.fn(async () => undefined).mockRejectedValueOnce(cause);
	const f = await renderFn({
		leaveFn,
	});
	errorFn.mockClear();
	await act(async () => {
		f.readBackFn()();
	});
	expect(errorFn).toHaveBeenCalledExactlyOnceWith(
		"Editor recovery could not return to its host.",
		cause,
	);
	expect(f.readButtonFn().disabled).toBe(false);
	await act(async () => {
		f.readBackFn()();
	});
	expect(leaveFn).toHaveBeenCalledTimes(2);
	expect(errorFn).toHaveBeenCalledOnce();
});

it("does not let a late retired host failure clear the successor's pending Back or report an old error", async () => {
	const oldHost = gateFn();
	const nextHost = gateFn();
	const errorFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const leaveFn = vi.fn(() => nextHost.promise).mockImplementationOnce(() => oldHost.promise);
	const f = await renderFn({
		leaveFn,
	});
	try {
		await act(async () => {
			f.readBackFn()();
		});
		await f.navigateFn("missing-b");
		await act(async () => {
			f.readBackFn()();
		});
		errorFn.mockClear();
		await act(async () => oldHost.reject(new Error("Late retired failure")));
		expect(errorFn).not.toHaveBeenCalled();
		expect(f.readButtonFn().disabled).toBe(true);
	} finally {
		await act(async () => {
			oldHost.resolve();
			nextHost.resolve();
		});
	}
	expect(f.readButtonFn().disabled).toBe(false);
});

it.each([
	"settle",
	"project",
	"unmount",
] as const)(
	"preserves accepted catalog settlement and recovery navigation on %s",
	async (retirement) => {
		const work = gateFn();
		removeFn.mockReturnValueOnce(work.promise);
		const accepted = RendererRuntime.runPromise(catalog.removeFx("pending"));
		await vi.waitFor(() => expect(removeFn).toHaveBeenCalledOnce());
		const f = await renderFn({
			desktopHost: true,
		});
		try {
			const backFn = f.readBackFn();
			await act(async () => {
				backFn();
				backFn();
			});
			await vi.waitFor(() => expect(catalogIdleFn).toHaveBeenCalledOnce());
			expect(f.router.state.location.pathname).toBe("/desktop/studio/missing-a");
			if (retirement === "unmount") await f.unmountFn();
			else if (retirement === "project") await f.navigateFn("missing-b");
			await act(async () => {
				work.resolve();
				await accepted;
			});
			if (retirement === "settle")
				await vi.waitFor(() =>
					expect(f.router.state.location.pathname).toBe("/desktop/games"),
				);
			else
				expect(f.router.state.location.pathname).toBe(
					retirement === "project"
						? "/desktop/studio/missing-b"
						: "/desktop/studio/missing-a",
				);
			expect(removeFn).toHaveBeenCalledOnce();
		} finally {
			work.resolve();
			await accepted;
		}
	},
);
