// @vitest-environment jsdom
import { act } from "react";
import { expect, it } from "vitest";
import { mountProjectFormFn } from "./ProjectFormCommands.lifecycle.test/fixture";

it("locks delayed Board edits while the native Form's accepted Save settles", async () => {
	const f = await mountProjectFormFn();
	const gate = Promise.withResolvers<void>();
	let saving: Promise<boolean> | undefined;
	const commitFn = f.replaceConfigFn.getMockImplementation();
	if (commitFn === undefined) throw new Error("Missing native write.");
	f.replaceConfigFn.mockImplementationOnce(async (request) => {
		await gate.promise;
		return commitFn(request);
	});
	try {
		await act(async () => f.readFn().controller.form.setFieldValue("title", "Accepted draft"));
		const old = f.readFn();
		const before = old.controller.form.state.values;
		await act(async () => {
			saving = old.controller.saveFn();
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.readFn().controller.isSaving).toBe(true);
		await act(async () => {
			old.board.changeCellsFn([]);
			old.board.setInitializedFn(false);
		});
		expect(f.readFn().controller.form.state.values).toBe(before);
		await act(async () => {
			gate.resolve();
			expect(await saving).toBe(true);
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.router.state.location.pathname).toBe(
			"/desktop/studio/project-one/project/detail/images",
		);
	} finally {
		gate.resolve();
		await saving;
		await f.unmountFn();
	}
});
