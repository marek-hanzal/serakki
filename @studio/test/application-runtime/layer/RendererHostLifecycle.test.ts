// @vitest-environment jsdom

import { Cause, Effect, Exit, ManagedRuntime } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";

const lifecycle = vi.hoisted(
	(): {
		events: string[];
		shutdownCause?: Cause.Cause<unknown>;
	} => ({
		events: [],
	}),
);
vi.mock("~studio/studio-board/fx/createStudioBoardGameResourceFx", async (importOriginal) => {
	const original =
		await importOriginal<
			typeof import("~studio/studio-board/fx/createStudioBoardGameResourceFx")
		>();
	return {
		createStudioBoardGameResourceFx: () =>
			original.createStudioBoardGameResourceFx().pipe(
				Effect.map((owner) => ({
					...owner,
					shutdownFx: Effect.sync(() => {
						lifecycle.events.push("board-shutdown");
					}).pipe(
						Effect.andThen(
							Effect.suspend(() =>
								lifecycle.shutdownCause === undefined
									? owner.shutdownFx
									: Effect.failCause(lifecycle.shutdownCause),
							),
						),
					),
				})),
			),
	};
});

afterEach(() => {
	lifecycle.events.length = 0;
	delete lifecycle.shutdownCause;
});

it("retains the entire Board shutdown Cause as the Scope defect while clearing UI owners", async () => {
	const cause = Cause.combine(
		Cause.fail(new Error("Disposal rejected")),
		Cause.die(new Error("Disposal defect")),
	);
	lifecycle.shutdownCause = cause;
	const runtime = ManagedRuntime.make(TestRendererLayer);
	runtime.runSync(StudioBoardGameResource);
	const exit = await Effect.runPromiseExit(runtime.disposeEffect);
	if (Exit.isSuccess(exit)) throw new Error("Expected Board finalizer defect.");
	const defects = exit.cause.reasons.filter(Cause.isDieReason);
	expect(defects.some((reason) => reason.defect === cause)).toBe(true);
	expect(lifecycle.events).toEqual([
		"board-shutdown",
	]);
	expect(RendererAtomRegistry.get(StudioBoardGameResourceOwnerAtom)).toBeUndefined();
	expect(RendererAtomRegistry.get(StudioUnsavedChangesOwnerAtom)).toBeUndefined();
});
