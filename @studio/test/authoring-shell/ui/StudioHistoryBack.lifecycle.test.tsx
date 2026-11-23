// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { createFixtureFn } from "./StudioHistoryBack.lifecycle.test/fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
const path = "/studio/back-a/build";

it("uses real browser history after a project replacement", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	await f.navigateFn(path.replace("back-a", "back-b"));
	const nativeBack = vi.spyOn(f.router.history, "back");
	await act(async () => {
		f.backFn();
		await vi.waitFor(() => expect(f.router.state.location.pathname).toBe(path));
	});
	expect(nativeBack).toHaveBeenCalledOnce();
});
