// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import type { deleteStudioItemFx } from "~/item-authoring/fx/deleteStudioItemFx";
import { mountFn, pathFn, projectFn, readFn } from "./useDeleteController.lifecycle.test/fixture";

const lower = vi.hoisted(() => ({
	deleteFx: vi.fn<(props: deleteStudioItemFx.Props) => Effect.Effect<void, unknown>>(),
}));
vi.mock("~/item-authoring/fx/deleteStudioItemFx", () => ({
	deleteStudioItemFx: lower.deleteFx,
}));
let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	lower.deleteFx.mockReset();
});

const failure = new ProjectRepositoryError({
	operation: "delete-item",
	message: "Rejected.",
});
const composite = Cause.combine(Cause.fail(failure), Cause.die(new Error("Publication defect")));

it("keeps a local RuleSet-blocked preview mounted without admitting Safe or Force deletion", async () => {
	fixture = await mountFn();
	const project = projectFn();
	const stone = project.config.itemById.get("stone");
	if (stone === undefined) throw new Error("Missing rule owner.");
	await act(async () => {
		RendererAtomRegistry.set(StudioProjectAtom(project.projectId), {
			replacement: {
				...project,
				config: {
					...project.config,
					itemById: new Map(project.config.itemById).set(stone.uid, {
						...stone,
						conditions: [
							...stone.conditions,
							{
								uid: "condition:water-present",
								title: "Water present",
								ruleSets: [
									RuleSetSchema.parse({
										uid: "water-present",
										title: "Water present",
										rules: [
											{
												type: "range",
												min: 1,
												query: {
													selector: {
														type: "item",
														itemUid: "water",
													},
													distance: "any",
												},
											},
										],
									}),
								],
							},
						],
					}),
				},
			},
		});
	});
	expect(readFn().forceImpact).toBeUndefined();
	expect(
		readFn().blockers.some(
			({ path, forceDeletable }) =>
				path[0] === "items" && path[1] === stone.uid && !forceDeletable,
		),
	).toBe(true);
	await act(async () => readFn().openFn(false));
	await act(async () => readFn().openFn(true));
	expect(readFn().confirming).toBeNull();
	expect(lower.deleteFx).not.toHaveBeenCalled();
});

it("retains a typed failure and its safe confirmation for a fresh retry", async () => {
	lower.deleteFx.mockReturnValueOnce(Effect.fail(failure)).mockReturnValue(Effect.void);
	fixture = await mountFn();
	await act(async () => readFn().openFn(false));
	await act(async () => readFn().confirmFn());
	expect(readFn().error).toBe(failure);
	expect(readFn().confirming).toBe("safe");
	expect(readFn().deleting).toBe(false);
	await act(async () => readFn().confirmFn());
	expect(lower.deleteFx).toHaveBeenCalledTimes(2);
	expect(readFn().error).toBeUndefined();
	expect(readFn().deleting).toBe(false);
});

it.each([
	Cause.interrupt(),
	composite,
])(
	"settles a retired command without changing its successor and reports only unexpected Cause: %s",
	async (cause) => {
		const gate = Promise.withResolvers<void>();
		const settledFn = vi.fn();
		lower.deleteFx.mockReturnValue(
			Effect.promise(() => gate.promise).pipe(
				Effect.andThen(Effect.sync(settledFn)),
				Effect.andThen(Effect.failCause(cause)),
				Effect.uninterruptible,
			),
		);
		fixture = await mountFn();
		const f = fixture;
		const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
		let pending: Promise<void> | undefined;
		try {
			await act(async () => readFn().openFn(false));
			await act(async () => {
				pending = readFn().confirmFn();
			});
			await f.navigateFn(pathFn("view-b"));
			await act(async () => readFn().openFn(false));
			await act(async () => {
				gate.resolve();
				await pending;
			});
			expect(settledFn).toHaveBeenCalledOnce();
			expect(readFn().confirming).toBe("safe");
			expect(readFn().deleting).toBe(false);
			expect(readFn().error).toBeUndefined();
			if (Cause.hasInterruptsOnly(cause)) expect(diagnostic).not.toHaveBeenCalled();
			else expect(diagnostic).toHaveBeenCalledExactlyOnceWith(expect.any(String), cause);
		} finally {
			gate.resolve();
			await pending;
			diagnostic.mockRestore();
		}
	},
);
