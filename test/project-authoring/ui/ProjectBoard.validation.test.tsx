// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountProjectFormFn } from "./ProjectFormCommands.lifecycle.test/fixture";

it("reveals the same invalid Space on each Save without replacing the draft or pinning user selection", async () => {
	const f = await mountProjectFormFn();
	try {
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/board",
			}),
		);
		const form = f.readFn().controller.form;
		await act(async () => {
			form.setFieldValue("title", "Retained Board draft");
			form.setFieldValue("start.spaces", [
				{
					space: 0,
					templateUid: "initial",
				},
				{
					space: 1,
					templateUid: "missing",
				},
			]);
			f.readFn().board.selectSpaceFn(2);
		});
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(false));
		expect(f.readFn().board.selectedSpace).toBe(1);
		expect(f.readFn().board.error).toBeDefined();
		await act(async () => f.readFn().board.selectSpaceFn(0));
		expect(f.readFn().board.selectedSpace).toBe(0);
		expect(f.readFn().board.error).toBeUndefined();
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(false));
		expect(f.readFn().board.selectedSpace).toBe(1);
		expect(f.readFn().controller.form).toBe(form);
		expect(form.state.values.title).toBe("Retained Board draft");
		expect(form.state.values.start.spaces[1]?.templateUid).toBe("missing");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
	}
});

it("shows a template error on every Space using that template without moving manual selection during live validation", async () => {
	const f = await mountProjectFormFn();
	try {
		const form = f.readFn().controller.form;
		await act(async () => {
			form.setFieldValue("templates[0].board", [
				{
					itemUid: "missing",
					x: 0,
					y: 0,
				},
			]);
			form.setFieldValue("start.spaces", [
				{
					space: 0,
					templateUid: "initial",
				},
				{
					space: 1,
					templateUid: "initial",
				},
			]);
		});
		await act(async () => f.readFn().controller.saveFn());
		expect(f.readFn().board.selectedSpace).toBe(0);
		expect(f.readFn().board.error).toBeDefined();
		await act(async () => f.readFn().board.selectSpaceFn(1));
		expect(f.readFn().board.error).toBeDefined();
		await act(async () => f.readFn().board.selectSpaceFn(2));
		expect(f.readFn().board.error).toBeUndefined();
		await act(async () => {
			form.setFieldValue("templates[0].board", [
				{
					itemUid: "missing-again",
					x: 0,
					y: 0,
				},
			]);
			await form.validate("change");
		});
		expect(f.readFn().board.selectedSpace).toBe(2);
		await act(async () => f.readFn().controller.saveFn());
		expect(f.readFn().board.selectedSpace).toBe(0);
		expect(form.state.values.templates[0]?.board[0]?.itemUid).toBe("missing-again");
	} finally {
		await f.unmountFn();
	}
});

it.each([
	"manual selection",
	"successor project",
] as const)("does not replay a late failed-Save navigation over %s", async (successor) => {
	const f = await mountProjectFormFn();
	const gate = Promise.withResolvers<void>();
	const arrived = Promise.withResolvers<void>();
	let saving: Promise<boolean> | undefined;
	const commitFn = f.router.commitLocation.bind(f.router);
	const navigation = vi
		.spyOn(f.router, "commitLocation")
		.mockImplementationOnce(async (options) => {
			await commitFn(options);
			arrived.resolve();
			await gate.promise;
		});
	try {
		const form = f.readFn().controller.form;
		await act(async () =>
			form.setFieldValue("start.spaces", [
				{
					space: 1,
					templateUid: "missing",
				},
			]),
		);
		await act(async () => {
			saving = f.readFn().controller.saveFn();
			await arrived.promise;
		});
		expect(f.readFn().board.selectedSpace).toBe(1);
		if (successor === "manual selection") {
			await act(async () => f.readFn().board.selectSpaceFn(2));
		} else {
			await act(async () =>
				f.router.navigate({
					href: "/desktop/studio/project-three/project/form/board",
					ignoreBlocker: true,
				}),
			);
		}
		await act(async () => {
			gate.resolve();
			await saving;
		});
		expect(f.readFn().board.selectedSpace).toBe(successor === "manual selection" ? 2 : 0);
		expect(f.readFn().controller.form === form).toBe(successor === "manual selection");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await saving;
		navigation.mockRestore();
		await f.unmountFn();
	}
});

it("rejects a validation reveal whose original section retired before validation completed", async () => {
	const f = await mountProjectFormFn();
	const gate = Promise.withResolvers<void>();
	const validated = Promise.withResolvers<void>();
	let saving: Promise<boolean> | undefined;
	const form = f.readFn().controller.form;
	const submitFn = form.handleSubmit.bind(form);
	const submission = vi.spyOn(form, "handleSubmit").mockImplementationOnce(async (meta) => {
		await submitFn(meta);
		validated.resolve();
		await gate.promise;
	});
	try {
		await act(async () =>
			form.setFieldValue("start.spaces", [
				{
					space: 1,
					templateUid: "missing",
				},
			]),
		);
		await act(async () => {
			saving = f.readFn().controller.saveFn();
			await validated.promise;
		});
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/board",
			}),
		);
		await act(async () => f.readFn().board.selectSpaceFn(2));
		await act(async () => {
			gate.resolve();
			await saving;
		});
		expect(f.readFn().board.selectedSpace).toBe(2);
		expect(f.readFn().controller.form).toBe(form);
		expect(form.state.values.start.spaces[0]?.templateUid).toBe("missing");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await saving;
		submission.mockRestore();
		await f.unmountFn();
	}
});

it("honors a new routed initial Space instead of replaying the draft's earlier validation reveal", async () => {
	const f = await mountProjectFormFn();
	try {
		const form = f.readFn().controller.form;
		await act(async () =>
			form.setFieldValue("start.spaces", [
				{
					space: 1,
					templateUid: "missing",
				},
			]),
		);
		await act(async () => f.readFn().controller.saveFn());
		expect(f.readFn().board.selectedSpace).toBe(1);
		await f.remountBoardFn(2);
		expect(f.readFn().board.selectedSpace).toBe(2);
		expect(f.readFn().board.error).toBeUndefined();
		await act(async () => f.readFn().controller.saveFn());
		expect(f.readFn().board.selectedSpace).toBe(1);
		expect(f.readFn().controller.form).toBe(form);
	} finally {
		await f.unmountFn();
	}
});
