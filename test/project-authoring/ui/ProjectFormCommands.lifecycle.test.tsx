// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountProjectFormFn } from "./ProjectFormCommands.lifecycle.test/fixture";

it.each([
	"exit",
	"refresh",
] as const)(
	"retires user Save, Board and avatar callbacks while %s owns the dirty decision",
	async (action) => {
		const f = await mountProjectFormFn();
		const idle = Promise.withResolvers<void>();
		if (action === "refresh")
			f.awaitIdleFn.mockImplementation(async () => {
				await idle.promise;
				return {
					type: "success",
					value: undefined,
				};
			});
		try {
			await act(async () =>
				f.readFn().controller.form.setFieldValue("title", "Retained draft"),
			);
			const old = f.readFn();
			const picker = await f.openAvatarFn();
			const before = old.controller.form.state.values;
			await act(async () => {
				if (action === "exit") f.exitFn();
				else f.refreshFn();
				expect(await old.controller.saveFn()).toBe(false);
				old.board.changeCellsFn([]);
				old.board.assignTemplateFn("");
				picker.onSelectItemFn("hero");
			});
			if (action === "exit") expect(f.owner.getSnapshotFn().promptOpen).toBe(true);
			expect(f.replaceConfigFn).not.toHaveBeenCalled();
			expect(f.readFn().controller.form.state.values).toBe(before);
			await act(async () => {
				if (action === "exit") await f.owner.decideFn("cancel");
				else {
					idle.resolve();
					await vi.waitFor(() => expect(f.admission.isNavigationBlockedFn()).toBe(false));
				}
			});
			await act(async () => {
				await old.controller.saveFn();
				old.board.changeCellsFn([]);
				picker.onSelectItemFn("hero");
			});
			if (action === "exit") expect(f.readFn().controller.form.state.values).toBe(before);
			else
				expect(f.readFn().controller.form.state.values.title).toBe(
					f.project.config.meta.title,
				);
			const fresh = await f.openAvatarFn();
			await act(async () => {
				fresh.onSelectItemFn("hero");
				f.readFn().board.changeCellsFn([]);
			});
			expect(f.readFn().controller.form.state.values.avatars["avatar-01"]).toBe("hero");
			expect(f.readFn().controller.form.state.values.templates[0]?.board).toEqual([]);
			f.releaseCommitFn();
			await act(async () => expect(await f.readFn().controller.saveFn()).toBe(true));
			expect(f.replaceConfigFn).toHaveBeenCalledOnce();
			expect(f.router.state.location.pathname).toBe(
				"/desktop/studio/project-one/project/detail/images",
			);
		} finally {
			idle.resolve();
			await f.owner.decideFn("cancel");
			await f.unmountFn();
		}
	},
);
it("keeps avatar picker requests distinct across cancel/reopen and retains the same native draft", async () => {
	const f = await mountProjectFormFn();
	try {
		const form = f.readFn().controller.form;
		const old = await f.openAvatarFn();
		await act(async () => old.onCloseFn());
		const fresh = await f.openAvatarFn("avatar-02");
		await act(async () => {
			old.onCloseFn();
			old.onSelectItemFn("hero");
		});
		expect(form.state.values.avatars["avatar-01"]).toBe("");
		expect(form.state.values.avatars["avatar-02"]).toBe("");
		await act(async () => fresh.onSelectItemFn("hero"));
		expect(f.readFn().controller.form).toBe(form);
		expect(form.state.values.avatars["avatar-02"]).toBe("hero");
	} finally {
		await f.unmountFn();
	}
});
it("does not replay a confirmed Discard return over a successor project", async () => {
	const f = await mountProjectFormFn();
	let discard: Promise<void> | undefined;
	try {
		await act(async () => f.readFn().controller.form.setFieldValue("title", "Unsaved"));
		await act(async () => {
			discard = f.readFn().navigation.discardFn();
		});
		expect(f.owner.getSnapshotFn().promptOpen).toBe(true);
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-three/project/detail/general",
				ignoreBlocker: true,
			}),
		);
		await act(async () => {
			await f.owner.decideFn("discard");
			await discard;
		});
		expect(f.router.state.location.pathname).toBe(
			"/desktop/studio/project-three/project/detail/general",
		);
	} finally {
		await f.owner.decideFn("cancel");
		await f.unmountFn();
	}
});
it("routes validation to its avatar and rejects that section's callbacks after moving to another section", async () => {
	const f = await mountProjectFormFn();
	try {
		const old = f.readFn().navigation;
		await act(async () =>
			old.onInvalidDestinationFn({
				sectionId: "images",
				avatar: 2,
			}),
		);
		expect(f.router.state.location.search).toMatchObject({
			avatar: 2,
		});
		const oldAvatar = await f.openAvatarFn();
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/board",
			}),
		);
		await act(async () => {
			await old.onSavedFn();
			await old.discardFn();
			oldAvatar.onSelectItemFn("hero");
		});
		expect(f.router.state.location.pathname).toBe(
			"/desktop/studio/project-one/project/form/board",
		);
		expect(f.readFn().controller.form.state.values.avatars["avatar-01"]).toBe("");
	} finally {
		await f.unmountFn();
	}
});

it("locks delayed Board and avatar completions while the native Form's accepted Save settles", async () => {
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
		const picker = await f.openAvatarFn();
		const before = old.controller.form.state.values;
		await act(async () => {
			saving = old.controller.saveFn();
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.readFn().controller.isSaving).toBe(true);
		await act(async () => {
			old.board.changeCellsFn([]);
			old.board.assignTemplateFn("");
			picker.onSelectItemFn("hero");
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
