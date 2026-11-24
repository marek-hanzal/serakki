// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { mountFn, pathFn, projectFn, readFn } from "./StudioResourceDelete.lifecycle.test/fixture";
const Uids = {
	first: 6033,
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
] as const)("uses exact %s deletion identity and returns to its library", async (type) => {
	fixture = await mountFn(type);
	const f = fixture;
	await f.navigateFn(pathFn(type, "visual-b"));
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
				artwork: "visual/artwork",
				image: "visual/image",
				music: "audio/music",
				sfx: "audio/sfx",
			}[type]
		}`,
	);
	if (type === "image" || type === "artwork")
		expect(f.router.state.location.search).toMatchObject({
			filter: "unused",
		});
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
	expect(f.router.state.location.pathname).toBe("/studio/visual-a/visual/image");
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
