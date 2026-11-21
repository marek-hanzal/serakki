// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { mountFn, pathFn, projectFn, readFn } from "./StudioResourceDelete.lifecycle.test/fixture";
const Uids = {
	first: 6033,
	second: 8003,
};

/** Replaces one accepted deletion Effect when a scenario needs an exact failure Cause; otherwise the real command runs. */
const deletion = vi.hoisted(
	(): {
		overrideFx?: () => Effect.Effect<void, unknown>;
	} => ({}),
);
vi.mock("~studio/resource-authoring/fx/deleteStudioResourceFx", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("~studio/resource-authoring/fx/deleteStudioResourceFx")
		>();
	return {
		deleteStudioResourceFx: (props: Parameters<typeof actual.deleteStudioResourceFx>[0]) =>
			deletion.overrideFx?.() ?? actual.deleteStudioResourceFx(props),
	};
});

let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	delete deletion.overrideFx;
	vi.restoreAllMocks();
});

it.each([
	"artwork",
	"image",
	"music",
	"sfx",
] as const)("uses exact %s deletion identity and current confirmation", async (type) => {
	fixture = await mountFn(type);
	const f = fixture;
	if (type === "image") {
		const closed = readFn();
		await act(async () => closed.openFn());
		const old = readFn();
		await f.navigateFn(pathFn(type, "visual-a", Uids.second));
		await act(async () => closed.openFn());
		expect(readFn().confirming).toBe(false);
		await act(async () => readFn().openFn());
		await act(async () => {
			old.cancelFn();
			await old.confirmFn();
		});
		expect(readFn().confirming).toBe(true);
		expect(f.deleteResourcesFn).not.toHaveBeenCalled();
		const second = readFn();
		await f.navigateFn(pathFn(type, "visual-b"));
		await act(async () => {
			await second.confirmFn();
			old.openFn();
		});
		expect(readFn().confirming).toBe(false);
		expect(f.deleteResourcesFn).not.toHaveBeenCalled();
	} else {
		await f.navigateFn(pathFn(type, "visual-b"));
	}
	await act(async () => readFn().openFn());
	await act(async () => readFn().confirmFn());
	expect(f.deleteResourcesFn).toHaveBeenCalledExactlyOnceWith({
		projectId: "visual-b",
		resourceUids: [
			Uids.first,
		],
		expectedRevision: 1,
	});
	expect(projectFn().resources.some(({ uid }) => uid === Uids.first)).toBe(true);
	expect(projectFn("visual-b").resources.some(({ uid }) => uid === Uids.first)).toBe(false);
	expect(f.router.state.location.pathname).toBe(
		`/studio/visual-b/${
			{
				artwork: "artwork",
				image: "images",
				music: "audio/music",
				sfx: "audio/sfx",
			}[type]
		}`,
	);
	if (type === "image" || type === "artwork")
		expect(f.router.state.location.search).toMatchObject({
			query: "needle",
			filter: "unused",
		});
});

it("retires confirmation on same-revision publication and rejects missing or retyped resource", async () => {
	fixture = await mountFn();
	const f = fixture;
	await act(async () => readFn().openFn());
	const old = readFn();
	await act(async () => {
		RendererAtomRegistry.set(StudioProjectAtom("visual-a"), {
			replacement: {
				...projectFn(),
			},
		});
		await old.confirmFn();
	});
	expect(f.deleteResourcesFn).not.toHaveBeenCalled();
	expect(readFn().confirming).toBe(false);
	for (const type of [
		"sfx",
		undefined,
	] as const) {
		await act(async () =>
			RendererAtomRegistry.set(StudioProjectAtom("visual-a"), {
				replacement: {
					...projectFn(),
					resources: projectFn().resources.flatMap((resource) => {
						if (resource.uid !== Uids.first)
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
	expect(f.deleteResourcesFn).not.toHaveBeenCalled();
});

it("admits one same-stack confirmation and settles it in its original project while a successor owns its own confirmation", async () => {
	fixture = await mountFn();
	const f = fixture;
	const commitFn = f.deleteResourcesFn.getMockImplementation();
	if (!commitFn) throw Error("Missing commit.");
	const gate = Promise.withResolvers<void>();
	f.deleteResourcesFn.mockImplementationOnce(async (request) => {
		await gate.promise;
		return commitFn(request);
	});
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn());
		await act(async () => {
			const confirmation = readFn();
			pending = confirmation.confirmFn();
			void confirmation.confirmFn();
			confirmation.cancelFn();
		});
		await vi.waitFor(() => expect(f.deleteResourcesFn).toHaveBeenCalledOnce());
		expect(readFn()).toMatchObject({
			deleting: true,
			confirming: true,
		});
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
	expect(f.deleteResourcesFn).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe(pathFn("image", "visual-b"));
	expect(readFn().confirming).toBe(true);
	expect(readFn().error).toBeUndefined();
	expect(projectFn().resources.some(({ uid }) => uid === Uids.first)).toBe(false);
	expect(projectFn("visual-b").resources.some(({ uid }) => uid === Uids.first)).toBe(true);
});

it("preserves a failed deletion for retry", async () => {
	fixture = await mountFn();
	const f = fixture;
	const failure = new ProjectRepositoryError({
		operation: "delete-resource",
		message: "Resource deletion rejected.",
	});
	deletion.overrideFx = () => Effect.fail(failure);
	await act(async () => readFn().openFn());
	await act(async () => readFn().confirmFn());
	expect(readFn()).toMatchObject({
		error: failure,
		deleting: false,
		confirming: true,
	});
	delete deletion.overrideFx;
	await act(async () => readFn().confirmFn());
	expect(f.deleteResourcesFn).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe("/studio/visual-a/images");
});

it("reports an unexpected Cause from an accepted deletion after its view retired", async () => {
	fixture = await mountFn();
	const f = fixture;
	const accepted = Promise.withResolvers<void>();
	const cause = Cause.combine(
		Cause.fail(
			new ProjectRepositoryError({
				operation: "delete-resource",
				message: "Rejected",
			}),
		),
		Cause.die(new Error("Retired publication defect")),
	);
	deletion.overrideFx = () =>
		Effect.promise(() => accepted.promise).pipe(Effect.andThen(Effect.failCause(cause)));
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn());
		await act(async () => {
			pending = readFn().confirmFn();
		});
		await f.navigateFn(pathFn("image", "visual-b"));
	} finally {
		const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
		await act(async () => {
			accepted.resolve();
			await pending;
		});
		expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
			"Retired resource deletion failed.",
			cause,
		);
	}
	expect(f.router.state.location.pathname).toBe(pathFn("image", "visual-b"));
});
