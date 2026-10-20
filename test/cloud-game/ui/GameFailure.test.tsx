// @vitest-environment jsdom
import { Cause } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountFn } from "./GameFailure.test/mountFn";

it("admits one Return and blocks Reload until the actual Hub navigation settles", async () => {
	const gate = Promise.withResolvers<void>();
	const beforeHubLoadFn = vi.fn(() => gate.promise);
	const f = await mountFn({
		beforeHubLoadFn,
	});
	const returnFn = f.retainedFn("return to hub");
	const reloadFn = f.retainedFn("reload game");
	try {
		await act(async () => {
			void returnFn();
			void returnFn();
			reloadFn();
		});
		await vi.waitFor(() => expect(beforeHubLoadFn).toHaveBeenCalledOnce());
		expect(f.navigation).toHaveBeenCalledOnce();
		expect(f.reloadFn).not.toHaveBeenCalled();
		expect(f.buttonFn("return to hub").disabled).toBe(true);
		expect(f.buttonFn("reload game").disabled).toBe(true);
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.host.querySelector('[data-ui="TestHub"]')).not.toBeNull());
	await act(async () => {
		void returnFn();
		reloadFn();
	});
	expect(f.navigation).toHaveBeenCalledOnce();
	expect(f.reloadFn).not.toHaveBeenCalled();
});

it("consumes Reload admission before native navigation and handles a synchronous rejection", async () => {
	const f = await mountFn();
	f.reloadFn.mockImplementationOnce(() => {
		throw new Error("Reload refused");
	});
	await act(async () => f.retainedFn("reload game")());
	expect(f.host.textContent).toContain("Reload refused");
	expect(f.buttonFn("reload game").disabled).toBe(false);
	const reloadFn = f.retainedFn("reload game");
	const returnFn = f.retainedFn("return to hub");
	await act(async () => {
		reloadFn();
		reloadFn();
		void returnFn();
	});
	expect(f.reloadFn).toHaveBeenCalledTimes(2);
	expect(f.navigation).not.toHaveBeenCalled();
	expect(f.buttonFn("return to hub").disabled).toBe(true);
});

it("handles a rejected Return, preserves every Cause reason and admits a retry", async () => {
	const f = await mountFn();
	const cause = Cause.combine(Cause.fail(new Error("Return failed")), Cause.die("Return defect"));
	f.navigation.mockRejectedValueOnce(cause);
	await act(async () => {
		await f.retainedFn("return to hub")();
	});
	expect(f.host.textContent).toContain("Return failed");
	expect(f.host.textContent).toContain("Return defect");
	expect(f.buttonFn("return to hub").disabled).toBe(false);
	await act(async () => {
		await f.retainedFn("return to hub")();
	});
	expect(f.router.state.location.pathname).toBe("/my/serakki/home");
});

it("retires old callbacks and late rejection when the package changes in the same view", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<void>();
	f.navigation.mockReturnValueOnce(gate.promise);
	const returnFn = f.retainedFn("return to hub");
	const reloadFn = f.retainedFn("reload game");
	let accepted: unknown;
	await act(async () => {
		accepted = returnFn();
	});
	await act(async () =>
		f.navigateFn({
			to: "/my/game/$packageId",
			params: {
				packageId: "serakki-mini",
			},
		}),
	);
	await act(async () => {
		void returnFn();
		reloadFn();
	});
	expect(f.navigation).toHaveBeenCalledOnce();
	expect(f.reloadFn).not.toHaveBeenCalled();
	const successor = Promise.withResolvers<void>();
	f.navigation.mockReturnValueOnce(successor.promise);
	let successorAccepted: unknown;
	await act(async () => {
		successorAccepted = f.retainedFn("return to hub")();
	});
	await act(async () => {
		gate.reject(new Error("Old package failure"));
		await accepted;
	});
	expect(f.host.textContent).not.toContain("Old package failure");
	expect(f.buttonFn("return to hub").disabled).toBe(true);
	await act(async () => {
		successor.resolve();
		await successorAccepted;
	});
	expect(f.buttonFn("return to hub").disabled).toBe(false);
	await act(async () => {
		await f.retainedFn("return to hub")();
	});
	expect(f.router.state.location.pathname).toBe("/my/mini/home");
});

it("releases a settled Return without a route commit so a canceled visit can retry", async () => {
	const f = await mountFn();
	f.navigation.mockResolvedValueOnce(undefined);
	await act(async () => {
		await f.retainedFn("return to hub")();
	});
	expect(f.router.state.location.pathname).toBe("/my/game/serakki");
	expect(f.buttonFn("return to hub").disabled).toBe(false);
	await act(async () => {
		await f.retainedFn("return to hub")();
	});
	expect(f.router.state.location.pathname).toBe("/my/serakki/home");
});

it("settles a superseded Return without publishing its rejection into the still visible old screen", async () => {
	const target = Promise.withResolvers<void>();
	const command = Promise.withResolvers<void>();
	const f = await mountFn({
		beforeHubLoadFn: () => target.promise,
	});
	f.navigation.mockReturnValueOnce(command.promise);
	let accepted: unknown;
	await act(async () => {
		accepted = f.retainedFn("return to hub")();
	});
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/my/mini/home",
			});
		});
		await act(async () => {
			command.reject(new Error("Superseded failure"));
			await accepted;
		});
		expect(f.host.querySelector('[data-ui="HostedGameFailure"]')).not.toBeNull();
		expect(f.host.textContent).not.toContain("Superseded failure");
		expect(f.buttonFn("return to hub").disabled).toBe(true);
	} finally {
		await act(async () => {
			target.resolve();
			await departure;
		});
	}
	expect(f.router.state.location.pathname).toBe("/my/mini/home");
});

it("retires an old pending Return when a competing navigation comes back to the same package", async () => {
	const target = Promise.withResolvers<void>();
	const command = Promise.withResolvers<void>();
	const f = await mountFn({
		beforeHubLoadFn: () => target.promise,
	});
	f.navigation.mockReturnValueOnce(command.promise);
	let accepted: unknown;
	await act(async () => {
		accepted = f.retainedFn("return to hub")();
	});
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/my/mini/home",
			});
		});
		await act(async () =>
			f.navigateFn({
				to: "/my/game/$packageId",
				params: {
					packageId: "serakki",
				},
			}),
		);
		await act(async () => {
			command.reject(new Error("Canceled visit failure"));
			await accepted;
		});
		expect(f.router.state.location.pathname).toBe("/my/game/serakki");
		expect(f.host.textContent).not.toContain("Canceled visit failure");
		expect(f.buttonFn("return to hub").disabled).toBe(false);
	} finally {
		await act(async () => {
			target.resolve();
			await departure;
		});
	}
});

it("retires callbacks and pending result when the same package reports a replacement failure", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<void>();
	f.navigation.mockReturnValueOnce(gate.promise);
	const returnFn = f.retainedFn("return to hub");
	const reloadFn = f.retainedFn("reload game");
	let accepted: unknown;
	await act(async () => {
		accepted = returnFn();
	});
	await act(async () => f.replaceErrorFn(new Error("Replacement failure")));
	await act(async () => {
		void returnFn();
		reloadFn();
	});
	expect(f.navigation).toHaveBeenCalledOnce();
	expect(f.reloadFn).not.toHaveBeenCalled();
	await act(async () => {
		gate.reject(new Error("Retired failure"));
		await accepted;
	});
	expect(f.host.textContent).toContain("Replacement failure");
	expect(f.host.textContent).not.toContain("Retired failure");
	expect(f.buttonFn("return to hub").disabled).toBe(false);
});

it("does not replace a competing pending navigation with either old action", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountFn({
		beforeHubLoadFn: () => gate.promise,
	});
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/my/mini/home",
			});
		});
		await vi.waitFor(() => expect(f.router.state.status).toBe("pending"));
		await act(async () => {
			void f.retainedFn("return to hub")();
			f.retainedFn("reload game")();
		});
		expect(f.navigation).not.toHaveBeenCalled();
		expect(f.reloadFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	expect(f.router.state.location.pathname).toBe("/my/mini/home");
});
