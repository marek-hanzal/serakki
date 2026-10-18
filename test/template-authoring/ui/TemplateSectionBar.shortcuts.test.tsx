// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./TemplateSectionBar.shortcuts.test/fixture";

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
// This suite proves routed draft/admission ownership; Board cells have their own interaction regressions.
vi.mock("~/board-authoring/ui/BoardGrid", () => ({
	BoardGrid: () => null,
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
const modes = [
	"detail",
	"form",
	"new",
] as const;
const pathFn = (mode: (typeof modes)[number], uid = "initial", section = "general") =>
	`/desktop/studio/template-a/templates/${mode === "new" ? "new" : `${encodeURIComponent(encodeRouteIdFn(uid))}/${mode}`}/${section}`;
const shortcutFn = (key = "b") => {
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

it.each(modes)(
	"retires %s callbacks through project, UID and detail/form/new round trips",
	async (mode) => {
		const path = pathFn(mode);
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		for (const replacement of [
			path.replace("template-a", "template-b"),
			...(mode === "new"
				? []
				: [
						pathFn(mode, "new"),
						pathFn(mode, "template.b"),
					]),
			...modes.filter((entry) => entry !== mode).map((entry) => pathFn(entry)),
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
		expect(f.router.state.location.pathname).toBe(path.replace("/general", "/board"));
	},
);

it.each(
	modes.flatMap((mode) =>
		(
			[
				"Exit",
				"Refresh",
			] as const
		).map((command) => ({
			mode,
			command,
		})),
	),
)(
	"rejects same-tick $mode sections during $command and preserves settlement",
	async ({ mode, command }) => {
		fixture = await createFixtureFn({
			initialPath: pathFn(mode),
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
		const retainedFn = shortcutFn();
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
		await act(async () => shortcutFn()());
		expect(f.router.state.location.pathname).toBe(pathFn(mode).replace("/general", "/board"));
	},
);

it.each(
	modes.flatMap((mode) => [
		{
			mode,
			change: "project",
			replacement: pathFn(mode, "initial", "board").replace("template-a", "template-b"),
		},
		...(mode === "new"
			? []
			: [
					{
						mode,
						change: "UID new",
						replacement: pathFn(mode, "new", "board"),
					},
				]),
		...modes
			.filter((entry) => entry !== mode)
			.map((entry) => ({
				mode,
				change: entry,
				replacement: pathFn(entry, "new", "board"),
			})),
	]),
)(
	"rejects $mode callbacks before a pending $change replacement commits",
	async ({ mode, replacement }) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: pathFn(mode),
			sectionLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn("g");
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: replacement,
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
		await act(async () => shortcutFn("g")());
		expect(f.router.state.location.pathname).toBe(replacement.replace("/board", "/general"));
	},
);

it.each(modes)("allows same-owner %s section supersession without late rollback", async (mode) => {
	const path = pathFn(mode);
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
				href: path.replace("/general", "/board"),
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		await act(async () => shortcutFn("g")());
		expect(f.router.state.location.pathname).toBe(path);
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	expect(f.router.state.location.pathname).toBe(path);
});

it.each(modes)("rejects %s callbacks during departure and after unmount", async (mode) => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		initialPath: pathFn(mode),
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

it.each([
	"form",
	"new",
] as const)("keeps the %s draft across General/Board and cancelled departure", async (mode) => {
	fixture = await createFixtureFn({
		initialPath: pathFn(mode),
	});
	const f = fixture;
	const fieldFn = () => {
		const field = f.host.querySelector<HTMLInputElement>('[data-ui="EditorTextControlInput"]');
		if (field === null) throw new Error("Missing title.");
		return field;
	};
	await act(async () => {
		const field = fieldFn();
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
			field,
			"Retained draft",
		);
		field.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
	await act(async () => shortcutFn()());
	expect(f.unsaved.getSnapshotFn().promptOpen).toBe(false);
	await act(async () => shortcutFn("g")());
	expect(fieldFn().value).toBe("Retained draft");
	await act(async () => {
		void f.router.navigate({
			href: pathFn("detail"),
		});
	});
	await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => {
		await f.unsaved.decideFn("cancel");
	});
	expect(fieldFn().value).toBe("Retained draft");
	expect(f.router.state.location.pathname).toBe(pathFn(mode));
});
