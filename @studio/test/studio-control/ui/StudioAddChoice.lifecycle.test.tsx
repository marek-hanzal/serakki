// @vitest-environment jsdom
import {
	choiceFn,
	keyFn,
	mountFn,
	observed,
	optionFn,
} from "./StudioAddChoice.lifecycle.test/fixture";
import { act } from "react";
import { flushSync } from "react-dom";
import { expect, it, vi } from "vitest";

it("keeps original digit positions, ignores repeat/disabled choices and consumes an opening once", async () => {
	const callbacks = Array.from(
		{
			length: 10,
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
	await act(async () => choiceFn("10").click());
	expect(callbacks[9]).toHaveBeenCalledOnce();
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
	await f.openFn();
	const cancel = document.querySelector<HTMLButtonElement>('[data-action="cancel add choice"]');
	if (cancel === null) throw new Error("Missing cancel.");
	await act(async () => cancel.click());
	expect(selectFn).not.toHaveBeenCalled();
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
