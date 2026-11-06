// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { StudioForm } from "~/authoring-form/ui/StudioForm";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const DurationForm = () => {
	const form = StudioForm.useAppForm({
		defaultValues: {
			runtimeMs: 2500,
		},
		validators: {
			onChange: z.object({
				runtimeMs: z.number().int().nonnegative(),
			}),
		},
	});
	return (
		<>
			<form.AppField name="runtimeMs">
				{(field) => <field.DurationField label="Runtime" />}
			</form.AppField>
			<form.Subscribe selector={(state) => state.values.runtimeMs}>
				{(runtimeMs) => <output>{runtimeMs}</output>}
			</form.Subscribe>
			<form.Subscribe selector={(state) => state.isValid}>
				{(valid) => <output data-valid={valid} />}
			</form.Subscribe>
			<button
				type="button"
				onClick={() => form.reset()}
			>
				Reset
			</button>
		</>
	);
};

it("keeps duration text bound to millisecond form values through invalid edits and reset", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () => root.render(<DurationForm />));
	const input = host.querySelector<HTMLInputElement>('input[name="runtimeMs"]');
	const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (input === null || valueSetter === undefined)
		throw new Error("Missing native duration input.");
	const changeFn = async (text: string) => {
		await act(async () => {
			valueSetter.call(input, text);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
	};
	expect(input.value).toBe("00:02.5");
	await act(async () => input.focus());
	await changeFn("01:01.2346");
	expect(host.querySelector("output")?.textContent).toBe("61235");
	await act(async () => input.blur());
	expect(input.value).toBe("01:01.235");
	await act(async () => input.focus());
	await changeFn("01:");
	expect(host.querySelector("output")?.textContent).toBe("NaN");
	expect(host.querySelector('[data-valid="false"]')).not.toBeNull();
	await act(async () => input.blur());
	expect(input.value).toBe("01:");
	await act(async () => host.querySelector("button")?.click());
	expect(input.value).toBe("00:02.5");
	expect(host.querySelector("output")?.textContent).toBe("2500");
	expect(host.querySelector('[data-valid="true"]')).not.toBeNull();
	await changeFn("90");
	expect(host.querySelector("output")?.textContent).toBe("90000");
	const wheelEventFn = (deltaY: number) =>
		new WheelEvent("wheel", {
			deltaY,
			cancelable: true,
			bubbles: true,
		});
	const wheelFn = async (deltaY: number) => {
		const event = wheelEventFn(deltaY);
		await act(async () => input.dispatchEvent(event));
		return event.defaultPrevented;
	};
	expect(await wheelFn(-100)).toBe(false);
	expect(host.querySelector("output")?.textContent).toBe("90000");
	await act(async () => input.focus());
	expect(await wheelFn(-100)).toBe(true);
	expect(host.querySelector("output")?.textContent).toBe("390000");
	await act(async () => {
		input.dispatchEvent(wheelEventFn(100));
		input.dispatchEvent(wheelEventFn(100));
	});
	expect(host.querySelector("output")?.textContent).toBe("0");
});
