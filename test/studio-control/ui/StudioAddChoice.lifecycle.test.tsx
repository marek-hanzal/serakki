// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { StudioShellNavigationContext } from "~/authoring-shell/ui/StudioShellNavigationContext";
import { StudioAddChoice } from "~/studio-control/ui/StudioAddChoice";
import type { useStudioAddChoiceController } from "~/studio-control/ui/useStudioAddChoiceController";
import type { StudioCollectionAddGroup } from "~/studio-control/type/StudioCollectionAddGroup";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

const observed = vi.hoisted<{
	current?: useStudioAddChoiceController.Output;
}>(() => ({}));
vi.mock("~/studio-control/ui/useStudioAddChoiceController", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/studio-control/ui/useStudioAddChoiceController")>();
	return {
		useStudioAddChoiceController: (props: useStudioAddChoiceController.Props) => {
			const result = original.useStudioAddChoiceController(props);
			observed.current = result;
			return result;
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	observed.current = undefined;
	document.body.replaceChildren();
});

const mountFn = async (
	initial: readonly ActionMenuOption[],
	awayLoaderFn = async () => {},
	groups?: readonly StudioCollectionAddGroup[],
) => {
	let publishFn: (options: readonly ActionMenuOption[]) => void = () => {
		throw new Error("Not mounted.");
	};
	const Form = () => {
		const [options, setOptionsFn] = useState(initial);
		publishFn = setOptionsFn;
		return (
			<StudioAddChoice
				title="Add a Rule"
				options={options}
				groups={groups}
			/>
		);
	};
	const rootRoute = createRootRoute({
		component: () => (
			<StudioShellNavigationContext
				value={{
					enabled: true,
					canNavigateFn: () => true,
				}}
			>
				<Outlet />
			</StudioShellNavigationContext>
		),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/form",
				component: Form,
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/away",
				loader: awayLoaderFn,
				component: () => null,
			}),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/form",
			],
		}),
		defaultPendingMs: 60000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
	});
	await act(async () => root.render(<RouterProvider router={router} />));
	const trigger = host.querySelector<HTMLButtonElement>('[data-ui="StudioAddChoiceTrigger"]');
	if (trigger === null) throw new Error("Missing add trigger.");
	const openFn = async () => {
		await act(async () => trigger.click());
	};
	return {
		router,
		trigger,
		openFn,
		publishFn: (options: readonly ActionMenuOption[]) => publishFn(options),
	};
};
const optionFn = (id: string, onSelectFn = vi.fn()): ActionMenuOption => ({
	id,
	label: id,
	description: id,
	icon: null,
	onSelectFn,
});
const overlayFn = () => {
	const overlay = document.querySelector<HTMLDivElement>('[data-ui="StudioAddChoiceBackdrop"]');
	if (overlay === null) throw new Error("Missing choice overlay.");
	return overlay;
};
const choiceFn = (id: string) => {
	const button = document.querySelector<HTMLButtonElement>(
		`[data-ui="StudioAddChoiceOption"][data-ui-id="${id}"]`,
	);
	if (button === null) throw new Error("Missing choice.");
	return button;
};
const keyFn = async (key: string, repeat = false) => {
	await act(async () =>
		overlayFn().dispatchEvent(
			new KeyboardEvent("keydown", {
				key,
				repeat,
				bubbles: true,
				cancelable: true,
			}),
		),
	);
};

it("keeps original digit positions, ignores repeat/disabled choices and consumes an opening once", async () => {
	const callbacks = Array.from(
		{
			length: 11,
		},
		() => vi.fn(),
	);
	const options = callbacks.map((callback, index) => ({
		...optionFn(String(index + 1), callback),
		disabled: index === 1,
	}));
	const f = await mountFn(options);
	await f.openFn();
	await keyFn("2");
	await keyFn("9", true);
	expect(callbacks.every((callback) => callback.mock.calls.length === 0)).toBe(true);
	const old = observed.current?.dialog;
	if (old === undefined) throw new Error("Missing opening.");
	await keyFn("9");
	await act(async () => {
		old.chooseFn(options[8]!);
		old.chooseFn(options[8]!);
	});
	expect(callbacks[8]).toHaveBeenCalledOnce();
	expect(callbacks.filter((callback) => callback.mock.calls.length > 0)).toHaveLength(1);
	expect(document.querySelector('[data-ui="StudioAddChoiceDialog"]')).toBeNull();
	await f.openFn();
	await act(async () => old.closeFn());
	expect(document.querySelector('[data-ui="StudioAddChoiceDialog"]')).not.toBeNull();
	await act(async () => choiceFn("11").click());
	expect(callbacks[10]).toHaveBeenCalledOnce();
});

it("dismisses without mutation and lets only the foreground dialog choose", async () => {
	const selectFn = vi.fn();
	const f = await mountFn([
		optionFn("one", selectFn),
	]);
	await f.openFn();
	const leakedFn = vi.fn();
	document.addEventListener("keydown", leakedFn);
	try {
		await keyFn("s");
		expect(leakedFn).not.toHaveBeenCalled();
	} finally {
		document.removeEventListener("keydown", leakedFn);
	}
	const confirmation = document.createElement("div");
	confirmation.dataset.uiOverlayLayer = "confirmation";
	document.body.append(confirmation);
	await keyFn("1");
	await act(async () => choiceFn("one").click());
	expect(selectFn).not.toHaveBeenCalled();
	confirmation.remove();
	await keyFn("Escape");
	expect(selectFn).not.toHaveBeenCalled();
	expect(document.activeElement).toBe(f.trigger);
	await f.openFn();
	const cancel = document.querySelector<HTMLButtonElement>('[data-action="cancel add choice"]');
	if (cancel === null) throw new Error("Missing cancel.");
	await act(async () => cancel.click());
	expect(selectFn).not.toHaveBeenCalled();
	expect(document.activeElement).toBe(f.trigger);
});

it("revokes a queued domain callback when composed content publishes replacement options", async () => {
	const previousFn = vi.fn();
	const currentFn = vi.fn();
	let publishFn = () => {};
	const stale = {
		...optionFn("one", previousFn),
		icon: (
			<span
				data-publish
				onClick={() => flushSync(publishFn)}
			>
				Publish
			</span>
		),
	};
	const f = await mountFn([
		stale,
	]);
	publishFn = () =>
		f.publishFn([
			optionFn("one", currentFn),
		]);
	await f.openFn();
	const icon = document.querySelector<HTMLElement>("[data-publish]");
	if (icon === null) throw new Error("Missing composed icon.");
	await act(async () => icon.click());
	expect(previousFn).not.toHaveBeenCalled();
	expect(currentFn).not.toHaveBeenCalled();
	await act(async () => choiceFn("one").click());
	expect(currentFn).toHaveBeenCalledOnce();
});

it("cannot mutate the old form while another route waits to replace it", async () => {
	const gate = Promise.withResolvers<void>();
	const selectFn = vi.fn();
	const f = await mountFn(
		[
			optionFn("one", selectFn),
		],
		() => gate.promise,
	);
	await f.openFn();
	let pending!: Promise<void>;
	await act(async () => {
		pending = f.router.navigate({
			href: "/away",
		});
	});
	try {
		await vi.waitFor(() => expect(f.router.state.location.pathname).toBe("/away"));
		expect(choiceFn("one").isConnected).toBe(true);
		await act(async () => choiceFn("one").click());
		expect(selectFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await act(async () => pending);
	}
});

it("keeps creation categories inside one opening and retires abandoned leaf callbacks on cancellation", async () => {
	const appendFn = vi.fn();
	const plain = optionFn(
		"plain",
		vi.fn(() => appendFn("plain")),
	);
	const conditional = optionFn(
		"conditional",
		vi.fn(() => appendFn("conditional")),
	);
	const groups: readonly StudioCollectionAddGroup[] = [
		{
			id: "outcome",
			label: "Outcome",
			description: "Direct result",
			icon: null,
			options: [
				plain,
			],
		},
		{
			id: "conditional-outcome",
			label: "Conditional outcome",
			description: "Gated result",
			icon: null,
			options: [
				conditional,
			],
		},
	];
	const fixture = await mountFn(
		[
			plain,
			conditional,
		],
		undefined,
		groups,
	);
	await fixture.openFn();
	await act(async () => choiceFn("conditional-outcome").click());
	expect(appendFn).not.toHaveBeenCalled();
	const abandoned = choiceFn("conditional");
	await act(async () => {
		const cancel = document.querySelector<HTMLButtonElement>(
			'[data-action="cancel add choice"]',
		);
		if (cancel === null) throw new Error("Missing creation cancellation.");
		cancel.click();
		abandoned.click();
	});
	expect(appendFn).not.toHaveBeenCalled();
	await fixture.openFn();
	await keyFn("1");
	expect(appendFn).not.toHaveBeenCalled();
	await act(async () => choiceFn("plain").click());
	expect(appendFn.mock.calls).toEqual([
		[
			"plain",
		],
	]);
	await fixture.openFn();
	expect(choiceFn("outcome")).not.toBeNull();
	await act(async () => choiceFn("conditional-outcome").click());
	await act(async () => {
		const cancel = document.querySelector<HTMLButtonElement>(
			'[data-action="cancel add choice"]',
		);
		if (cancel === null) throw new Error("Missing creation cancellation.");
		cancel.click();
	});
	await fixture.openFn();
	expect(choiceFn("conditional-outcome")).not.toBeNull();
	expect(appendFn).toHaveBeenCalledTimes(1);
});
