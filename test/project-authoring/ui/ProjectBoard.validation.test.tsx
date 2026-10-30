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
			form.setFieldValue("start.initialSpaceUids", [
				"initial",
				"missing",
			]);
			f.readFn().board.selectSpaceFn("second");
		});
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(false));
		expect(f.readFn().board.selectedSpace).toBe("missing");
		expect(f.readFn().board.error).toBeDefined();
		await act(async () => f.readFn().board.selectSpaceFn("initial"));
		expect(f.readFn().board.selectedSpace).toBe("initial");
		expect(f.readFn().board.error).toBeUndefined();
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(false));
		expect(f.readFn().board.selectedSpace).toBe("missing");
		expect(f.readFn().controller.form).toBe(form);
		expect(form.state.values.title).toBe("Retained Board draft");
		expect(form.state.values.start.initialSpaceUids[1]).toBe("missing");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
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
			form.setFieldValue("start.initialSpaceUids", [
				"missing",
			]),
		);
		await act(async () => {
			saving = f.readFn().controller.saveFn();
			await arrived.promise;
		});
		expect(f.readFn().board.selectedSpace).toBe("missing");
		if (successor === "manual selection") {
			await act(async () => f.readFn().board.selectSpaceFn("second"));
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
		expect(f.readFn().board.selectedSpace).toBe(
			successor === "manual selection" ? "second" : "initial",
		);
		expect(f.readFn().controller.form === form).toBe(successor === "manual selection");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await saving;
		navigation.mockRestore();
		await f.unmountFn();
	}
});
