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
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanupFn);

describe("EditorPageHelp", () => {
	it("opens page-owned guidance and closes it without navigating", async () => {
		const { container } = await mountFn();

		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull();
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="EditorPageHelpOpen"]')?.click(),
		);
		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).not.toBeNull();

		await act(async () =>
			document.querySelector<HTMLButtonElement>('[data-ui="EditorPageHelpClose"]')?.click(),
		);
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull(),
		);

		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="EditorPageHelpOpen"]')?.click(),
		);
		const backdrop = document.querySelector('[data-ui="EditorPageHelpBackdrop"]');
		await act(async () =>
			backdrop?.dispatchEvent(
				new MouseEvent("pointerdown", {
					bubbles: true,
				}),
			),
		);
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull(),
		);
	});
});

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

it("does not restore an exiting dialog's focus to a reused trigger on the next page", async () => {
	const { router } = await mountFn();
	await openFn();
	await act(async () => buttonFn("EditorPageHelpClose").click());
	await act(async () =>
		router.navigate({
			href: "/b",
		}),
	);
	await vi.waitFor(() =>
		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull(),
	);
	expect(document.activeElement).toBe(document.querySelector('[data-ui="DestinationField"]'));
});

it("rejects retained open during pending navigation and after leaving then returning", async () => {
	const waiting = Promise.withResolvers<void>();
	const { router } = await mountFn(() => waiting.promise);
	const oldOpen = readClickFn("EditorPageHelpOpen");
	await openFn();
	const close = readClickFn("EditorPageHelpClose");
	let navigation: Promise<void> | undefined;
	try {
		await act(async () => {
			navigation = router.navigate({
				href: "/waiting",
			});
		});
		await vi.waitFor(() => expect(router.state.status).toBe("pending"));
		await invokeRetainedFn(close);
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull(),
		);
		await invokeRetainedFn(oldOpen);
		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull();
		await act(async () =>
			router.navigate({
				href: "/b",
			}),
		);
		await act(async () =>
			router.navigate({
				href: "/a",
			}),
		);
		await invokeRetainedFn(oldOpen);
		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).toBeNull();
		await openFn();
		expect(document.querySelector('[data-ui="EditorPageHelpDialog"]')).not.toBeNull();
	} finally {
		waiting.resolve();
		await act(async () => navigation);
	}
});
