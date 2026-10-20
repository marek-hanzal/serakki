// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { EditorForm } from "~/authoring-form/ui/EditorForm";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const SecondsForm = () => {
	const form = EditorForm.useAppForm({
		defaultValues: {
			runtimeMs: 2500,
		},
	});
	return (
		<>
			<form.AppField name="runtimeMs">
				{(field) => <field.SecondsField label="Runtime" />}
			</form.AppField>
			<form.Subscribe selector={(state) => state.values.runtimeMs}>
				{(runtimeMs) => <output>{runtimeMs}</output>}
			</form.Subscribe>
		</>
	);
};

it("binds displayed seconds to rounded millisecond values in the actual native form", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () => root.render(<SecondsForm />));
	const input = host.querySelector<HTMLInputElement>('input[name="runtimeMs"]');
	const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (input === null || valueSetter === undefined)
		throw new Error("Missing native seconds input.");
	expect(input.value).toBe("2.5");
	await act(async () => {
		valueSetter.call(input, "1.2346");
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
	expect(host.querySelector("output")?.textContent).toBe("1235");
});
