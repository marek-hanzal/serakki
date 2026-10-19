// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { mountFn, pathFn, projectFn, readFn } from "./EditorResourceDelete.lifecycle.test/fixture";

let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it.each([
	"artwork",
	"image",
	"music",
	"sfx",
] as const)(
	"retires %s confirmation and callbacks across resource/project replacement",
	async (type) => {
		fixture = await mountFn(type);
		const f = fixture;
		const closed = readFn();
		await act(async () => closed.openFn());
		const old = readFn();
		await f.navigateFn(pathFn(type, "visual-a", "second"));
		await act(async () => closed.openFn());
		expect(readFn().confirming).toBe(false);
		await act(async () => readFn().openFn());
		await act(async () => {
			old.cancelFn();
			await old.confirmFn();
		});
		expect(readFn().confirming).toBe(true);
		expect(f.deleteResourceFn).not.toHaveBeenCalled();
		const second = readFn();
		await f.navigateFn(pathFn(type, "visual-b"));
		await act(async () => {
			await second.confirmFn();
			old.openFn();
		});
		expect(readFn().confirming).toBe(false);
		expect(f.deleteResourceFn).not.toHaveBeenCalled();
		await act(async () => readFn().openFn());
		await act(async () => readFn().confirmFn());
		expect(f.deleteResourceFn).toHaveBeenCalledExactlyOnceWith({
			projectId: "visual-b",
			resourceUid: "first",
			expectedRevision: 1,
		});
		expect(projectFn().resources.some(({ uid }) => uid === "first")).toBe(true);
		expect(projectFn("visual-b").resources.some(({ uid }) => uid === "first")).toBe(false);
		expect(f.router.state.location.pathname).toBe(
			`/desktop/studio/visual-b/${type === "image" ? "images" : type}`,
		);
		if (type === "image" || type === "artwork")
			expect(f.router.state.location.search).toMatchObject({
				query: "needle",
				filter: "unused",
			});
	},
);

it.each([
	"Exit",
	"Refresh",
])("rejects old callbacks during/after %s and admits fresh confirmation", async (command) => {
	fixture = await mountFn();
	const f = fixture;
	const closed = readFn();
	await act(async () => closed.openFn());
	const old = readFn();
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
			await old.confirmFn();
		});
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
		await act(async () => closed.openFn());
		expect(f.deleteResourceFn).not.toHaveBeenCalled();
		expect(readFn().confirming).toBe(false);
	} finally {
		await act(async () => gate.resolve());
	}
	await act(async () => vi.waitFor(() => expect(f.isPendingFn()).toBe(false)));
	await act(async () => {
		await old.confirmFn();
		closed.openFn();
	});
	expect(f.deleteResourceFn).not.toHaveBeenCalled();
	expect(readFn().confirming).toBe(false);
	await act(async () => readFn().openFn());
	await act(async () => readFn().confirmFn());
	expect(f.deleteResourceFn).toHaveBeenCalledOnce();
});

it("rejects canceled confirmations and old cancel after reopening, and admits one same-tick delete", async () => {
	fixture = await mountFn();
	const f = fixture;
	await act(async () => readFn().openFn());
	const old = readFn();
	await act(async () => {
		old.cancelFn();
		await old.confirmFn();
	});
	expect(f.deleteResourceFn).not.toHaveBeenCalled();
	await act(async () => readFn().openFn());
	await act(async () => {
		old.cancelFn();
		await old.confirmFn();
	});
	expect(readFn().confirming).toBe(true);
	const fresh = readFn();
	await act(async () =>
		Promise.all([
			fresh.confirmFn(),
			fresh.confirmFn(),
		]),
	);
	expect(f.deleteResourceFn).toHaveBeenCalledOnce();
});

it("rejects confirmation during pending project replacement and after unmount", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn((id: string) => (id === "visual-b" ? gate.promise : undefined));
	fixture = await mountFn("image", loaderFn);
	const f = fixture;
	await act(async () => readFn().openFn());
	const old = readFn();
	let navigation: Promise<void> | undefined;
	try {
		await act(async () => {
			navigation = f.router.navigate({
				href: pathFn("image", "visual-b"),
			});
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("visual-b"));
		await act(async () => old.confirmFn());
		expect(f.deleteResourceFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await navigation;
		});
	}
	await f.closeFn();
	fixture = undefined;
	await old.confirmFn();
	expect(f.deleteResourceFn).not.toHaveBeenCalled();
});

it("retires confirmation on same-revision publication and rejects missing or retyped resource", async () => {
	fixture = await mountFn();
	const f = fixture;
	await act(async () => readFn().openFn());
	const old = readFn();
	await act(async () => {
		RendererAtomRegistry.set(EditorProjectAtom("visual-a"), {
			replacement: {
				...projectFn(),
			},
		});
		await old.confirmFn();
	});
	expect(f.deleteResourceFn).not.toHaveBeenCalled();
	expect(readFn().confirming).toBe(false);
	for (const type of [
		"sfx",
		undefined,
	] as const) {
		await act(async () =>
			RendererAtomRegistry.set(EditorProjectAtom("visual-a"), {
				replacement: {
					...projectFn(),
					resources: projectFn().resources.flatMap((resource) => {
						if (resource.uid !== "first")
							return [
								resource,
							];
						if (type === undefined) return [];
						return [
							{
								...resource,
								type,
							},
						];
					}),
				},
			}),
		);
		await act(async () => {
			readFn().openFn();
			await old.confirmFn();
		});
		expect(readFn().confirming).toBe(false);
	}
	expect(f.deleteResourceFn).not.toHaveBeenCalled();
});

it("settles an accepted deletion in its original project while a successor owns its own confirmation", async () => {
	fixture = await mountFn();
	const f = fixture;
	const commitFn = f.deleteResourceFn.getMockImplementation();
	if (!commitFn) throw Error("Missing commit.");
	const gate = Promise.withResolvers<void>();
	f.deleteResourceFn.mockImplementationOnce(async (request) => {
		await gate.promise;
		return commitFn(request);
	});
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn());
		await act(async () => {
			pending = readFn().confirmFn();
		});
		await vi.waitFor(() => expect(f.deleteResourceFn).toHaveBeenCalledOnce());
		await f.navigateFn(pathFn("image", "visual-b"));
		expect(readFn().deleting).toBe(false);
		expect(readFn().confirming).toBe(false);
		await act(async () => readFn().openFn());
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	expect(f.router.state.location.pathname).toBe(pathFn("image", "visual-b"));
	expect(readFn().confirming).toBe(true);
	expect(readFn().error).toBeUndefined();
	expect(projectFn().resources.some(({ uid }) => uid === "first")).toBe(false);
	expect(projectFn("visual-b").resources.some(({ uid }) => uid === "first")).toBe(true);
});

it("does not replay a deletion's return replace after a newer navigation overtakes its held history blocker", async () => {
	fixture = await mountFn();
	const f = fixture;
	const gate = Promise.withResolvers<void>();
	const held = vi.fn(async () => {
		await gate.promise;
		return false;
	});
	const stopFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) =>
			nextLocation.pathname === "/desktop/studio/visual-a/images" ? held() : false,
	});
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn());
		await act(async () => {
			pending = readFn().confirmFn();
		});
		await vi.waitFor(() => expect(held).toHaveBeenCalledOnce());
		await f.navigateFn(pathFn("image", "visual-b"));
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
		stopFn();
	}
	expect(f.router.state.location.pathname).toBe(pathFn("image", "visual-b"));
	expect(projectFn().resources.some(({ uid }) => uid === "first")).toBe(false);
	expect(projectFn("visual-b").resources.some(({ uid }) => uid === "first")).toBe(true);
});
