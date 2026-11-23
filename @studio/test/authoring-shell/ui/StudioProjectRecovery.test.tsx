// @vitest-environment jsdom

import { Cause } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { renderFn } from "./StudioProjectRecovery.test/fixture";

it("reports a host failure and lets recovery Back retry", async () => {
	const cause = Cause.combine(Cause.fail(new Error("Host rejected")), Cause.die("Host defect"));
	const errorFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const leaveFn = vi.fn(async () => undefined).mockRejectedValueOnce(cause);
	const f = await renderFn({
		leaveFn,
	});
	errorFn.mockClear();
	await act(async () => f.readButtonFn().click());
	expect(errorFn).toHaveBeenCalledExactlyOnceWith(expect.any(String), cause);
	expect(f.readButtonFn().disabled).toBe(false);
	await act(async () => f.readButtonFn().click());
	expect(leaveFn).toHaveBeenCalledTimes(2);
	expect(errorFn).toHaveBeenCalledOnce();
});
