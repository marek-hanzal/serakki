// @vitest-environment jsdom

import { useParams } from "@tanstack/react-router";
import { detectPlatform } from "@tanstack/react-hotkeys";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./EditorSectionShortcuts.test/fixture";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		projectId: useParams({
			strict: false,
		}).projectId,
		title: "Edit",
	}),
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: new Map(),
		options: [],
		searchFn: () => [],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
const paths = [
	"/desktop/studio/section-a/editor/items/item-a/detail/identity",
	"/desktop/studio/section-a/project/detail/general",
];
const pressEditFn = () =>
	document.body.dispatchEvent(
		new KeyboardEvent("keydown", {
			key: "e",
			bubbles: true,
			cancelable: true,
		}),
	);

it.each(
	paths.flatMap((path) =>
		(
			[
				"Exit",
				"Refresh",
			] as const
		).map((command) => ({
			path,
			command,
		})),
	),
)(
	"rejects E during same-tick $command at $path and preserves settlement",
	async ({ path, command }) => {
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		const navigate = vi.spyOn(f.router, "navigate");
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				pressEditFn();
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(navigate).not.toHaveBeenCalled();
			expect(f.isPendingFn()).toBe(true);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
		if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
		else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		await act(async () => pressEditFn());
		expect(f.router.state.location.pathname).toBe(path.replace("/detail/", "/form/"));
	},
);

it("retires the old native listener after Exit preemption while a fresh E works", async () => {
	const registrations = vi.spyOn(window, "addEventListener");
	fixture = await createFixtureFn({
		initialPath: paths[0]!,
	});
	const f = fixture;
	const listeners = registrations.mock.calls.filter(([type]) => type === "keydown");
	expect(listeners).toHaveLength(1);
	const retainedFn = listeners[0]?.[1];
	if (typeof retainedFn !== "function") throw new Error("Missing native Edit listener.");
	const gate = Promise.withResolvers<void>();
	f.awaitIdleFn.mockImplementation(async () => {
		await gate.promise;
		return {
			type: "success",
			value: undefined,
		};
	});
	try {
		await act(async () => f.exitFn());
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () =>
		retainedFn.call(
			window,
			new KeyboardEvent("keydown", {
				key: "e",
				cancelable: true,
			}),
		),
	);
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => pressEditFn());
	expect(f.router.state.location.pathname).toBe(paths[0]!.replace("/detail/", "/form/"));
});

it("reads Spotlight admission in the opening tick and keeps native E available after close", async () => {
	const path = paths[0]!;
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => {
		document.body.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "K",
				code: "KeyK",
				shiftKey: true,
				metaKey: detectPlatform() === "mac",
				ctrlKey: detectPlatform() !== "mac",
				bubbles: true,
				cancelable: true,
			}),
		);
		pressEditFn();
	});
	expect(document.querySelector('[data-ui="EditorItemSpotlight"]')).not.toBeNull();
	expect(navigate).not.toHaveBeenCalled();
	await act(async () =>
		document.activeElement?.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	await act(async () => pressEditFn());
	expect(f.router.state.location.pathname).toBe(path.replace("/detail/", "/form/"));
});

it("uses the current native Edit link after an Item replacement and releases it on departure", async () => {
	const path = paths[0]!;
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	const successor = path.replace("item-a", "item-b");
	await f.navigateFn(successor);
	await act(async () => pressEditFn());
	expect(f.router.state.location.pathname).toBe(successor.replace("/detail/", "/form/"));
	await f.navigateFn("/outside");
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => pressEditFn());
	expect(navigate).not.toHaveBeenCalled();
});
