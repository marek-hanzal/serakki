// @vitest-environment jsdom
import { act, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { StudioForm } from "~studio/authoring-form/ui/StudioForm";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { useStudioFormPanelsController } from "~studio/studio-control/ui/useStudioFormPanelsController";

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

it("retires a portalled time editor's wheel admission before its input unmounts", async () => {
	const host = document.body.appendChild(document.createElement("div"));
	const portal = document.body.appendChild(document.createElement("div"));
	const root = createRoot(host);
	roots.push(root);
	const changeFn = vi.fn();
	const TimePanel = () => {
		const [time, setTimeFn] = useState(43_200_000);
		const { context } = useStudioFormPanelsController({
			title: "Form",
		});
		const { navigateFn } = context;
		useLayoutEffect(() => {
			navigateFn("time", 1, undefined, "detail", {
				list: "Time",
				entry: "Time",
			});
		}, [
			navigateFn,
		]);
		const [slot] = context.active;
		if (slot === undefined) return null;
		return (
			<StudioFormPanelsContext value={context}>
				<button
					type="button"
					data-action="return to form"
					onClick={() => context.returnToFn(slot, undefined)}
				>
					Return
				</button>
				<StudioPanelControls scope={slot}>
					{createPortal(
						<StudioTimeInput
							time={time}
							onChangeFn={(next) => {
								setTimeFn(next);
								changeFn(next);
							}}
						/>,
						portal,
					)}
				</StudioPanelControls>
			</StudioFormPanelsContext>
		);
	};
	await act(async () => root.render(<TimePanel />));
	const input = portal.querySelector("input");
	const back = host.querySelector("button");
	if (input === null || back === null) throw new Error("Missing time editor.");
	const wheelEventFn = (deltaY: number) =>
		new WheelEvent("wheel", {
			deltaY,
			bubbles: true,
			cancelable: true,
		});
	const up = wheelEventFn(-100);
	const down = wheelEventFn(100);
	await act(async () => {
		input.focus();
		input.dispatchEvent(up);
		input.dispatchEvent(down);
	});
	expect(changeFn.mock.calls).toEqual([
		[
			43_500_000,
		],
		[
			43_200_000,
		],
	]);
	expect(up.defaultPrevented && down.defaultPrevented).toBe(true);
	changeFn.mockClear();
	const retired = wheelEventFn(-100);
	await act(async () => {
		back.click();
		expect(input.isConnected).toBe(true);
		expect(document.activeElement).toBe(input);
		input.dispatchEvent(retired);
	});
	expect(changeFn).not.toHaveBeenCalled();
	expect(retired.defaultPrevented).toBe(false);
});
