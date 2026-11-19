// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import type { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import {
	dragFn,
	mountFn,
	observeFn,
	projectFn,
	readFn,
	rowFn,
	slotFn,
} from "./StudioSfxAssignment.lifecycle.test/fixture";
const Uids = {
	sharedSfx: 6046,
	oldStart: 6045,
	sampleMusic: 6032,
	unusedSfx: 6047,
};

vi.mock("~studio/sfx-authoring/ui/useStudioSfxManagerController", async (original) => {
	const actual =
		await original<typeof import("~studio/sfx-authoring/ui/useStudioSfxManagerController")>();
	return {
		useStudioSfxManagerController: () => observeFn(actual.useStudioSfxManagerController()),
	};
});
let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it.each([
	"Exit",
	"Refresh",
])(
	"retires assign, clear and drag callbacks during/after %s and admits fresh actions",
	async (command) => {
		fixture = await mountFn();
		const f = fixture;
		const old = readFn();
		await act(async () => old.setDraggedResourceUidFn(Uids.unusedSfx));
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				old.assignResourceFn("job:started", Uids.unusedSfx);
				old.assignResourceFn("item:spawned", undefined);
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(f.readProjectFn).not.toHaveBeenCalled();
			expect(f.replaceConfigFn).not.toHaveBeenCalled();
			expect(readFn().draggedResourceUid).toBeUndefined();
			expect(
				f.host.querySelector<HTMLButtonElement>('[data-ui="StudioSfxUnassign"]')?.disabled,
			).toBe(true);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		await act(async () => {
			old.assignResourceFn("job:started", Uids.unusedSfx);
			old.setDraggedResourceUidFn(Uids.unusedSfx);
		});
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		expect(readFn().draggedResourceUid).toBeUndefined();
		await act(async () => readFn().assignResourceFn("job:started", Uids.unusedSfx));
		await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
		await act(async () => {
			await f.drainFn();
			await vi.waitFor(() => expect(readFn().assignmentPending).toBe(false));
		});
		expect(projectFn().config.sfx?.events["job:started"]).toBe(Uids.unusedSfx);
		await act(async () => readFn().assignResourceFn("job:started", undefined));
		await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledTimes(2));
		await act(async () => f.drainFn());
		expect(projectFn().config.sfx?.events["job:started"]).toBeUndefined();
	},
);

it("rejects old actions during project replacement and drops from the retiring drag after replacement", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn((id: string) => (id === "visual-b" ? gate.promise : undefined));
	fixture = await mountFn({
		projectLoaderFn: loaderFn,
	});
	const f = fixture;
	const old = readFn();
	await dragFn(rowFn(f.host), "dragstart");
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: "/desktop/studio/visual-b/sfx",
			});
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("visual-b"));
		await act(async () => {
			old.assignResourceFn("job:started", Uids.unusedSfx);
			old.assignResourceFn("item:spawned", undefined);
		});
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	await dragFn(slotFn(f.host), "drop");
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await dragFn(rowFn(f.host), "dragstart");
	await act(async () => old.setDraggedResourceUidFn(undefined));
	expect(readFn().draggedResourceUid).toBe(Uids.unusedSfx);
	await dragFn(slotFn(f.host), "drop");
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	await act(async () => f.drainFn());
	expect(f.replaceConfigFn.mock.calls[0]?.[0]).toMatchObject({
		projectId: "visual-b",
		expectedRevision: 1,
	});
	expect(projectFn("visual-a").config.sfx?.events["job:started"]).toBe(Uids.oldStart);
});

it("rejects callbacks during departure and after unmount", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await mountFn({
		outsideLoaderFn: loaderFn,
	});
	const f = fixture;
	const old = readFn();
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: "/outside",
			});
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		await act(async () => {
			old.assignResourceFn("job:started", Uids.unusedSfx);
			old.assignResourceFn("item:spawned", undefined);
		});
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	await act(async () => old.assignResourceFn("item:spawned", undefined));
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
});

it("uses the current snapshot, rejects removed/non-SFX UIDs and admits a same-tick assignment once", async () => {
	fixture = await mountFn();
	const f = fixture;
	const old = readFn();
	await act(async () => {
		const current = projectFn();
		RendererAtomRegistry.set(StudioProjectAtom("visual-a"), {
			replacement: {
				...current,
				resources: current.resources.filter(({ uid }) => uid !== Uids.unusedSfx),
			},
		});
		old.assignResourceFn("job:started", Uids.unusedSfx);
		old.assignResourceFn("item:spawned", undefined);
	});
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () => {
		readFn().assignResourceFn("job:started", Uids.unusedSfx);
		readFn().assignResourceFn("job:started", Uids.sampleMusic);
		readFn().assignResourceFn("job:started", Uids.oldStart);
	});
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	const currentFn = readFn().assignResourceFn;
	await act(async () => {
		currentFn("job:started", Uids.sharedSfx);
		currentFn("item:spawned", undefined);
	});
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	expect(f.readProjectFn).toHaveBeenCalledOnce();
	await act(async () => f.drainFn());
	expect(projectFn().config.sfx?.events).toEqual({
		"job:started": Uids.sharedSfx,
		"item:spawned": Uids.sharedSfx,
	});
});

it.each([
	"success",
	"failure",
] as const)(
	"settles accepted %s in the original project without sharing pending or error with the successor",
	async (result) => {
		fixture = await mountFn();
		const f = fixture;
		const commitFn = f.replaceConfigFn.getMockImplementation();
		if (!commitFn) throw Error("Missing native commit.");
		const gate = Promise.withResolvers<void>();
		f.replaceConfigFn.mockImplementationOnce(async (request: saveProjectConfigFx.Props) => {
			await gate.promise;
			if (result === "failure") throw Error("Native assignment failure.");
			return commitFn(request);
		});
		try {
			await act(async () => readFn().assignResourceFn("job:started", Uids.unusedSfx));
			await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
			await f.navigateFn("/desktop/studio/visual-b/sfx");
			expect(readFn().assignmentPending).toBe(false);
			expect(readFn().assignmentError).toBeUndefined();
			await act(async () => readFn().assignResourceFn("item:spawned", undefined));
		} finally {
			await act(async () => {
				gate.resolve();
				await f.drainFn();
			});
		}
		await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledTimes(2));
		await act(async () => f.drainFn());
		expect(f.replaceConfigFn.mock.calls.map(([request]) => request.projectId)).toEqual([
			"visual-a",
			"visual-b",
		]);
		expect(projectFn("visual-a").config.sfx?.events["job:started"]).toBe(
			result === "success" ? Uids.unusedSfx : Uids.oldStart,
		);
		expect(projectFn("visual-b").config.sfx?.events).toEqual({
			"job:started": Uids.oldStart,
		});
		expect(readFn().assignmentError).toBeUndefined();
	},
);
