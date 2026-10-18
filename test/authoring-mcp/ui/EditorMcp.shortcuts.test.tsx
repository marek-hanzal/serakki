// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorMcpCommandAtom } from "~/authoring-mcp/atom/EditorMcpCommandAtom";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./EditorMcp.shortcuts.test/fixture";

const shortcuts = vi.hoisted(() => ({
	sections: new Map<string, (event: KeyboardEvent) => void>(),
}));
vi.mock("@tanstack/react-hotkeys", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-hotkeys")>()),
	useHotkeys: (
		bindings: ReadonlyArray<{
			readonly hotkey:
				| string
				| {
						readonly key: string;
				  };
			readonly callback: (event: KeyboardEvent) => void;
		}>,
	) => {
		for (const binding of bindings)
			if (typeof binding.hotkey !== "string")
				shortcuts.sections.set(binding.hotkey.key, binding.callback);
	},
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		if (projectId === undefined) throw new Error("Missing project identity.");
		return useAtomValue(EditorProjectAtom(projectId));
	},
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
	shortcuts.sections.clear();
});
const path = "/desktop/studio/mcp-a/mcp/server";
const shortcutFn = (key = "n") => {
	const callbackFn = shortcuts.sections.get(key);
	if (callbackFn === undefined) throw new Error(`Missing ${key}.`);
	return () =>
		callbackFn(
			new KeyboardEvent("keydown", {
				key,
				cancelable: true,
			}),
		);
};

it("retires callbacks after project A to B to A and leaving/reopening MCP", async () => {
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	for (const replacement of [
		path.replace("mcp-a", "mcp-b"),
		"/desktop/studio/mcp-a/notes",
	]) {
		const retainedFn = shortcutFn();
		await f.navigateFn(replacement);
		await f.navigateFn(path);
		const navigate = vi.spyOn(f.router, "navigate");
		navigate.mockClear();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	}
	await act(async () => shortcutFn()());
	expect(f.router.state.location.pathname).toBe(path.replace("/server", "/ngrok"));
	await act(async () => shortcutFn("s")());
	expect(f.router.state.location.pathname).toBe(path);
});

it.each([
	"Exit",
	"Refresh",
] as const)(
	"rejects same-tick MCP sections during %s and preserves settlement",
	async (command) => {
		const initialPath = command === "Exit" ? path : path.replace("/server", "/ngrok");
		fixture = await createFixtureFn({
			initialPath,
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
		const key = command === "Exit" ? "n" : "s";
		const retainedFn = shortcutFn(key);
		const navigate = vi.spyOn(f.router, "navigate");
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				retainedFn();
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
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => shortcutFn(key)());
		expect(f.router.state.location.pathname).toBe(
			command === "Exit" ? path.replace("/server", "/ngrok") : path,
		);
	},
);

it("rejects an old project's callback before pending replacement commits and admits the successor", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		initialPath: path,
		sectionLoaderFn: loaderFn,
	});
	const f = fixture;
	const retainedFn = shortcutFn("s");
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: path.replace("mcp-a", "mcp-b").replace("/server", "/ngrok"),
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	const navigate = vi.spyOn(f.router, "navigate");
	navigate.mockClear();
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => shortcutFn("s")());
	expect(f.router.state.location.pathname).toBe(path.replace("mcp-a", "mcp-b"));
});

it("allows same-project Server/Ngrok supersession without late loader rollback", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		initialPath: path,
		sectionLoaderFn: loaderFn,
	});
	const f = fixture;
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: path.replace("/server", "/ngrok"),
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		await act(async () => shortcutFn("s")());
		expect(f.router.state.location.pathname).toBe(path);
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	expect(f.router.state.location.pathname).toBe(path);
});

it("rejects MCP callbacks during pending departure and after unmount", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		initialPath: path,
		outsideLoaderFn: loaderFn,
	});
	const f = fixture;
	const retainedFn = shortcutFn();
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				href: "/outside",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	const navigate = vi.spyOn(f.router, "navigate");
	navigate.mockClear();
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/outside");
});

it("keeps an accepted MCP command alive through section navigation and owner unmount", async () => {
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	const gate = Promise.withResolvers<void>();
	const settled = {
		...f.overview,
		remotePassword: "settled-fixture-password",
	};
	f.commandFn.mockImplementation(async () => {
		await gate.promise;
		return {
			overview: settled,
		};
	});
	try {
		const start = f.host.querySelector<HTMLButtonElement>(
			'[data-action="start local mcp server"]',
		);
		if (start === null) throw new Error("Missing Local MCP action.");
		await act(async () => start.click());
		await vi.waitFor(() => expect(f.commandFn).toHaveBeenCalledOnce());
		await act(async () => shortcutFn()());
		expect(f.router.state.location.pathname).toBe(path.replace("/server", "/ngrok"));
		expect(RendererAtomRegistry.get(EditorMcpCommandAtom).kind).toBe("pending");
		await f.navigateFn("/outside");
		expect(f.unsubscribeFn).toHaveBeenCalledOnce();
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() =>
		expect(RendererAtomRegistry.get(EditorMcpCommandAtom)).toMatchObject({
			kind: "ready",
			overview: settled,
		}),
	);
	expect(f.commandFn).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe("/outside");
});
