// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { mountFocusFormFn } from "./Form.focus.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountFocusFormFn>> | undefined;
const mountFn = async (props?: { readonly invalidTitle?: boolean }) => {
	fixture = await mountFocusFormFn(props);
	return fixture;
};
afterEach(async () => {
	await act(async () => fixture?.closeFn());
	fixture = undefined;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
const pathFn = (section: string) => `/desktop/studio/view-a/editor/items/water/form/${section}`;
const saveFn = (host: HTMLElement) => {
	const save = host.querySelector<HTMLButtonElement>('[data-action="save changes"]');
	if (save === null) throw new Error("Missing Save.");
	return save;
};

it("focuses the newly mounted invalid section without replacing the native draft", async () => {
	const f = await mountFn();
	const form = f.readFn().form;
	expect(document.activeElement).toBe(f.titleFn());
	await f.navigateFn(pathFn("artwork"));
	const frameFn = await f.failSaveFn();
	expect(f.router.state.location.pathname).toBe(pathFn("identity"));
	await act(async () => frameFn(0));
	expect(document.activeElement).toBe(f.titleFn());
	expect(f.readFn().form).toBe(form);
	expect(form.state.values.title).toBe("");
});

it("allows only the latest failed submission to focus its field", async () => {
	const f = await mountFn();
	const oldFrameFn = await f.failSaveFn();
	const frameFn = await f.failSaveFn();
	expect(frameFn).not.toBe(oldFrameFn);
	const save = saveFn(f.host);
	await act(async () => save.focus());
	await act(async () => oldFrameFn(0));
	expect(document.activeElement).toBe(save);
	await act(async () => frameFn(0));
	expect(document.activeElement).toBe(f.titleFn());
});
