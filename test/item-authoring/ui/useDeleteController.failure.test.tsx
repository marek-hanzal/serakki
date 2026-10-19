// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { deleteEditorItemFx } from "~/item-authoring/fx/deleteEditorItemFx";
import { mountFn, pathFn, readFn } from "./useDeleteController.lifecycle.test/fixture";

const lower = vi.hoisted(() => ({
	deleteFx: vi.fn<(props: deleteEditorItemFx.Props) => Effect.Effect<void, unknown>>(),
}));
vi.mock("~/item-authoring/fx/deleteEditorItemFx", () => ({
	deleteEditorItemFx: lower.deleteFx,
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
it.each([
	Cause.die(new Error("Deletion defect")),
	Cause.interrupt(),
	composite,
])("preserves the entire nonrecoverable Cause at the mounted Item boundary: %s", async (cause) => {
	lower.deleteFx.mockReturnValue(Effect.failCause(cause));
	const caughtFn = vi.fn();
	fixture = await mountFn({
		onErrorFn: caughtFn,
	});
	await act(async () => readFn().openFn(false));
	await act(async () => readFn().confirmFn());
	expect(caughtFn).toHaveBeenCalledWith(cause);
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
			else
				expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
					"Retired Item deletion failed.",
					cause,
				);
		} finally {
			gate.resolve();
			await pending;
			diagnostic.mockRestore();
		}
	},
);
