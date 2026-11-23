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
			old.board.setInitializedFn(false);
		});
		expect(f.readFn().controller.form.state.values).toBe(before);
		await act(async () => {
			gate.resolve();
			expect(await saving).toBe(true);
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.router.state.location.pathname).toBe(
			"/studio/project-one/project/detail/introduction",
		);
	} finally {
		gate.resolve();
		await saving;
		await f.unmountFn();
	}
});

it("saves a changed Project ID under the routed project and lands on the new identity", async () => {
	const f = await mountProjectFormFn();
	try {
		await act(async () => f.readFn().controller.form.setFieldValue("id", "project-three"));
		await act(async () => {
			expect(await f.readFn().controller.saveFn()).toBe(true);
		});
		expect(f.replaceConfigFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				projectId: "project-one",
				config: expect.objectContaining({
					meta: expect.objectContaining({
						id: "project-three",
					}),
				}),
			}),
		);
		expect(f.router.state.location.pathname).toBe(
			"/studio/project-three/project/detail/introduction",
		);
	} finally {
		await f.unmountFn();
	}
});
