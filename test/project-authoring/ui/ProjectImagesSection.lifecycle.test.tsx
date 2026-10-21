// @vitest-environment jsdom
import { act } from "react";

import { expect, it, vi } from "vitest";
import { mountProjectFormFn } from "./ProjectFormCommands.lifecycle.test/fixture";

it("consumes an accepted avatar choice before the native draft notifies a reentrant subscriber", async () => {
	const f = await mountProjectFormFn();
	const form = f.readFn().controller.form;
	const choice = await f.openAvatarFn();
	const setValueFn = vi.spyOn(form, "setFieldValue");
	let reentered = false;
	const subscription = form.store.subscribe((state) => {
		if (reentered || state.values.avatars["avatar-01"] !== "hero") return;
		reentered = true;
		choice.onSelectItemFn("hero");
	});
	try {
		await act(async () => choice.onSelectItemFn("hero"));
		expect(reentered).toBe(true);
		expect(setValueFn.mock.calls.filter(([name]) => name === "avatars.avatar-01")).toHaveLength(
			1,
		);
		expect(form.state.values.avatars["avatar-01"]).toBe("hero");
	} finally {
		subscription.unsubscribe();
		setValueFn.mockRestore();
		await f.unmountFn();
	}
});
