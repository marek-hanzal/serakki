// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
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
		await act(async () =>
			f.readFn().controller.editFn({
				title: "Accepted draft",
			}),
		);
		const old = f.readFn();
		const before = old.controller.value;
		await act(async () => {
			saving = old.controller.saveFn();
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.readFn().controller.pending).toBe(true);
		await act(async () => {
			old.board.setInitializedFn(false);
		});
		expect(f.readFn().controller.value).toBe(before);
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
		await act(async () =>
			f.readFn().controller.editFn({
				id: "project-three",
			}),
		);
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

it("continues a leave prompt's Save of a changed Project ID to the new identity", async () => {
	const f = await mountProjectFormFn();
	try {
		await act(async () =>
			f.readFn().controller.editFn({
				id: "project-three",
			}),
		);
		await act(async () => {
			void f.router.navigate({
				href: "/studio/project-one/project/detail/general",
			});
		});
		await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
		await act(async () => f.unsaved.decideFn("save"));
		await vi.waitFor(() =>
			expect(f.router.state.location.pathname).toBe(
				"/studio/project-three/project/detail/general",
			),
		);
		expect(f.replaceConfigFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				projectId: "project-one",
			}),
		);
	} finally {
		await f.unmountFn();
	}
});
