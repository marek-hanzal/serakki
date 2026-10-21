// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { mountStudioFn, studioFixtureLayer } from "./MyStudioNew.test/fixture";

vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/workshop.svg",
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runPromise(RendererRuntime.installFx(studioFixtureLayer)));
afterAll(() => RendererRuntime.dispose());

it("confirms the Workshop's exact project and keeps its accepted deletion final after a failed listing", async () => {
	const fixture = await mountStudioFn("/my/studio/home", [
		"keep",
		"remove",
	]);
	const deletion = Promise.withResolvers<void>();
	const buttonFn = (action: string) => {
		const button = fixture.container.querySelector(`[data-action="${action}"]`);
		if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing ${action}.`);
		return button;
	};
	try {
		const remove = buttonFn("delete project remove");
		expect(remove.closest("a")).toBeNull();
		await act(async () => remove.click());
		expect(fixture.router.state.location.pathname).toBe("/my/studio/home");
		expect(fixture.deletes).not.toHaveBeenCalled();
		expect(
			fixture.container.querySelector('[data-ui="StudioProjectDeleteDialog"]')?.textContent,
		).toContain("remove");
		await act(async () => buttonFn("cancel project deletion").click());
		expect(fixture.deletes).not.toHaveBeenCalled();

		fixture.control.beforeDeleteFx = Effect.promise(() => deletion.promise);
		fixture.control.failAfterDelete = true;
		await act(async () => remove.click());
		await act(async () => {
			buttonFn("confirm project deletion").click();
			buttonFn("confirm project deletion").click();
			buttonFn("cancel project deletion").click();
		});
		expect(fixture.deletes).toHaveBeenCalledExactlyOnceWith("remove");
		expect(buttonFn("confirm project deletion").disabled).toBe(true);
		expect(buttonFn("cancel project deletion").disabled).toBe(true);
		expect(buttonFn("delete project keep").disabled).toBe(true);
		expect(await Effect.runPromise(fixture.memory.readProjectFx("remove"))).not.toBeNull();

		await act(async () => deletion.resolve());
		await vi.waitFor(() =>
			expect(
				fixture.container.querySelector('[data-ui="StudioProjectDeleteDialog"]'),
			).toBeNull(),
		);
		expect(await Effect.runPromise(fixture.memory.readProjectFx("remove"))).toBeNull();
		expect(await Effect.runPromise(fixture.memory.readProjectFx("keep"))).not.toBeNull();
		expect(fixture.container.querySelector('[data-action="open project remove"]')).toBeNull();
		expect(fixture.container.querySelector('[data-action="open project keep"]')).not.toBeNull();
		fixture.control.listFails = false;
		await act(async () => buttonFn("refresh projects").click());
		await vi.waitFor(() => expect(buttonFn("refresh projects").disabled).toBe(false));
		expect(fixture.deletes).toHaveBeenCalledOnce();
		expect(fixture.container.querySelector('[data-action="open project remove"]')).toBeNull();
	} finally {
		await act(async () => deletion.resolve());
		await fixture.closeFn();
	}
});
