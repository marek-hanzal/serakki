// @vitest-environment jsdom
import { act } from "react";
import { expect, it } from "vitest";
import { mountIdentityRenameFn } from "./useProjectIdentityRenameController.test/fixture";
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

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

it("does not rename a departed project after its unsaved decision completes", async () => {
	const f = await mountIdentityRenameFn();
	f.releaseCommitFn();
	f.releaseRouteFn();
	let dirty = true;
	const unregisterFn = await act(async () =>
		f.owner.registerFn("draft", {
			discardFn: () => {
				dirty = false;
			},
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: () => false,
			saveFn: async () => true,
		}),
	);
	let rename: Promise<void> | undefined;
	try {
		await act(async () => {
			rename = f.readControllerFn().renameFn("project-two");
		});
		expect(f.owner.getSnapshotFn().promptOpen).toBe(true);
		await act(async () =>
			f.router.navigate({
				href: "/studio/project-three/project/detail/general",
				ignoreBlocker: true,
			}),
		);
		await act(async () => {
			await f.owner.decideFn("discard");
			await rename;
		});
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			unregisterFn();
			await f.owner.decideFn("cancel");
		});
		await f.unmountFn();
	}
});

it("claims Rename once before a shared unsaved decision and keeps the admitted terminal route", async () => {
	const f = await mountIdentityRenameFn();
	f.releaseCommitFn();
	f.releaseRouteFn();
	let dirty = true;
	const unregisterFn = await act(async () =>
		f.owner.registerFn("rename-draft", {
			discardFn: () => {
				dirty = false;
			},
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: () => false,
			saveFn: async () => true,
		}),
	);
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
		expect(f.router.state.location.pathname).toBe("/studio/project-two/project/detail/general");
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
	} finally {
		await act(async () => {
			unregisterFn();
			await f.owner.decideFn("cancel");
		});
		await f.unmountFn();
	}
});
