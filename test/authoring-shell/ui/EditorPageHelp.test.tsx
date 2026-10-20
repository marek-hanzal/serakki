// @vitest-environment jsdom
import {
	buttonFn,
	cleanupFn,
	invokeRetainedFn,
	mountFn,
	openFn,
	readClickFn,
} from "./EditorPageHelp.test/fixture";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(cleanupFn);

it("retires an earlier opening's close and exit focus after same-stack close/reopen", async () => {
	await mountFn();
	const trigger = await openFn();
	const oldClose = readClickFn("EditorPageHelpClose");
	await invokeRetainedFn(oldClose, readClickFn("EditorPageHelpOpen"));
	await vi.waitFor(() =>
		expect(document.querySelectorAll('[data-ui="EditorPageHelpDialog"]')).toHaveLength(1),
	);
	expect(document.activeElement).toBe(buttonFn("EditorPageHelpClose"));
	await invokeRetainedFn(oldClose);
	await act(async () => new Promise<void>((resolveFn) => setTimeout(resolveFn, 250)));
	expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).not.toBeNull();
	expect(document.activeElement).toBe(buttonFn("EditorPageHelpClose"));
	await act(async () => buttonFn("EditorPageHelpClose").click());
	await vi.waitFor(() =>
		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull(),
	);
	expect(document.activeElement).toBe(trigger);
});

it("retires visible guidance on a committed page change without stealing destination focus", async () => {
	const { router } = await mountFn();
	await openFn();
	const oldClose = readClickFn("EditorPageHelpClose");
	await act(async () =>
		router.navigate({
			href: "/b",
		}),
	);
	await vi.waitFor(() =>
		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull(),
	);
	expect(document.activeElement).toBe(document.querySelector('[data-ui="DestinationField"]'));
	await openFn();
	await invokeRetainedFn(oldClose);
	expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).not.toBeNull();
});
