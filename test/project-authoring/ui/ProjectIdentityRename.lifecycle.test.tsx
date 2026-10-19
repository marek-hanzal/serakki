// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountIdentityRenameFn } from "./useProjectIdentityRenameController.test/fixture";
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"exit",
	"refresh",
] as const)(
	"rejects retained Rename admission during %s before React publishes pending",
	async (action) => {
		const f = await mountIdentityRenameFn();
		f.releaseCommitFn();
		f.releaseRouteFn();
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		const old = f.readControllerFn();
		try {
			await act(async () => {
				if (action === "exit") f.exitFn();
				else f.refreshFn();
				await old.renameFn("project-three");
			});
			expect(f.replaceConfigFn).not.toHaveBeenCalled();
			await act(async () => {
				gate.resolve();
				await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			});
		} finally {
			gate.resolve();
			await f.unmountFn();
		}
	},
);

it("does not let canceled confirmation callbacks borrow a reopened dialog", async () => {
	const f = await mountIdentityRenameFn();
	f.releaseCommitFn();
	f.releaseRouteFn();
	const old = f.readControllerFn();
	try {
		await act(async () => old.cancelFn());
		await act(async () => f.readControllerFn().openFn());
		await act(async () => old.cancelFn());
		expect(f.readControllerFn().confirming).toBe(true);
		await act(async () => old.renameFn("project-three"));
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
	}
});

it("rejects old project, snapshot, section and unmounted callbacks", async () => {
	const f = await mountIdentityRenameFn();
	f.releaseCommitFn();
	f.releaseRouteFn();
	const old = f.readControllerFn();
	try {
		await act(async () =>
			f.replaceProjectFn({
				...f.project,
			}),
		);
		await act(async () => old.renameFn("project-three"));
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-three/project/detail/general",
			}),
		);
		await act(async () => {
			old.openFn();
			await old.renameFn("project-two");
		});
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
	}
	await old.renameFn("project-three");
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
});

it("does not rename a departed project after its unsaved decision completes", async () => {
	const f = await mountIdentityRenameFn();
	f.releaseCommitFn();
	f.releaseRouteFn();
	let dirty = true;
	const unregisterFn = f.owner.registerFn("draft", {
		discardFn: () => {
			dirty = false;
		},
		isDirtyFn: () => dirty,
		isValidFn: () => true,
		ownsRouteFn: () => false,
		saveFn: async () => true,
	});
	let rename: Promise<void> | undefined;
	try {
		await act(async () => {
			rename = f.readControllerFn().renameFn("project-two");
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
			await rename;
		});
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		unregisterFn();
		await f.owner.decideFn("cancel");
		await f.unmountFn();
	}
});

it("claims Rename once before a shared unsaved decision and keeps the admitted terminal route", async () => {
	const f = await mountIdentityRenameFn();
	f.releaseCommitFn();
	f.releaseRouteFn();
	let dirty = true;
	const unregisterFn = f.owner.registerFn("rename-draft", {
		discardFn: () => {
			dirty = false;
		},
		isDirtyFn: () => dirty,
		isValidFn: () => true,
		ownsRouteFn: () => false,
		saveFn: async () => true,
	});
	let first: Promise<void> | undefined;
	let second: Promise<void> | undefined;
	try {
		const current = f.readControllerFn();
		await act(async () => {
			first = current.renameFn("project-two");
			second = current.renameFn("project-three");
		});
		expect(f.readControllerFn().pending).toBe(true);
		await act(async () => {
			await f.owner.decideFn("discard");
			await Promise.all([
				first,
				second,
			]);
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.readPhysicalIdFn()).toBe("project-two");
		expect(f.router.state.location.pathname).toBe(
			"/desktop/studio/project-two/project/detail/general",
		);
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
	} finally {
		unregisterFn();
		await f.owner.decideFn("cancel");
		await f.unmountFn();
	}
});
