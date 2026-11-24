import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { RuleSchema } from "~/rule/schema/RuleSchema";
import type { deleteStudioItemFx } from "~studio/item-authoring/fx/deleteStudioItemFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import {
	mountFn,
	pathFn,
	projectFn,
	readDialogFn,
	readFn,
} from "./useDeleteController.lifecycle.test/fixture";

const lower = vi.hoisted(() => ({
	deleteFx: vi.fn<(props: deleteStudioItemFx.Props) => Effect.Effect<void, unknown>>(),
}));
vi.mock("~studio/item-authoring/fx/deleteStudioItemFx", () => ({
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

/** Publishes the next revision as a peer (MCP or CLI) commit while the view stays mounted. */
const publishFn = (
	configFn: (config: ProjectPayloadSchema.Type["config"]) => ProjectPayloadSchema.Type["config"],
) =>
	act(async () => {
		const project = projectFn();
		RendererAtomRegistry.set(StudioProjectAtom(project.projectId), {
			commit: {
				...project,
				config: configFn(project.config),
				previousRevision: project.revision,
				revision: project.revision + 1,
			},
		});
	});
/** Adds a protected Rule reference to Water, which forbids Force delete. */
const referenceFromRuleFn = (
	config: ProjectPayloadSchema.Type["config"],
): ProjectPayloadSchema.Type["config"] => {
	const stone = config.itemById.get(6101);
	if (stone === undefined) throw new Error("Missing rule owner.");
	return {
		...config,
		itemById: new Map(config.itemById).set(stone.uid, {
			...stone,
			conditions: [
				...stone.conditions,
				{
					uid: 6301,
					title: "Water present",
					root: RuleSchema.parse({
						type: "range",
						min: 1,
						query: {
							selector: {
								type: "item",
								itemUid: U.water,
							},
							distance: "any",
						},
					}),
				},
			],
		}),
	};
};

it("keeps a local Rule-blocked preview mounted without admitting Safe or Force deletion", async () => {
	fixture = await mountFn();
	await publishFn(referenceFromRuleFn);
	expect(readFn().forceImpact).toBeUndefined();
	expect(readFn().blockers.some(({ path }) => path[0] === "items" && path[1] === "6101")).toBe(
		true,
	);
	await act(async () => readFn().openFn(false));
	await act(async () => readFn().openFn(true));
	expect(readFn().confirming).toBeNull();
	expect(lower.deleteFx).not.toHaveBeenCalled();
});

it("refuses an open Safe confirmation once a peer publication adds a blocker", async () => {
	fixture = await mountFn();
	await act(async () => readFn().openFn(false));
	await publishFn((config) => ({
		...config,
		spaces: config.spaces?.map((space) => ({
			...space,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: U.water,
				},
			],
		})),
	}));
	expect(readFn().confirming).toBe("safe");
	expect(readDialogFn()).toEqual({
		confirmDisabled: true,
		refusal: "Another change now uses this Item. Cancel and review its uses.",
	});
	await act(async () => readFn().confirmFn());
	expect(lower.deleteFx).not.toHaveBeenCalled();
});

it("keeps an open Force confirmation visible and refused once a peer adds a Rule reference", async () => {
	fixture = await mountFn({
		blocked: true,
	});
	await act(async () => readFn().openFn(true));
	await publishFn(referenceFromRuleFn);
	expect(readFn()).toMatchObject({
		confirming: "force",
		forceImpact: undefined,
	});
	expect(readDialogFn()).toEqual({
		confirmDisabled: true,
		refusal: "Another change added a reference inside a Rule. Force delete is unavailable.",
	});
	await act(async () => readFn().confirmFn());
	expect(lower.deleteFx).not.toHaveBeenCalled();
});

it("closes the dialog of a deletion that fails while a Refresh holds navigation", async () => {
	const deletionGate = Promise.withResolvers<void>();
	lower.deleteFx.mockReturnValue(
		Effect.promise(() => deletionGate.promise).pipe(Effect.andThen(Effect.fail(failure))),
	);
	fixture = await mountFn();
	const f = fixture;
	const refreshGate = Promise.withResolvers<void>();
	const refreshFn = f.refreshProjectFn.getMockImplementation();
	if (refreshFn === undefined) throw new Error("Missing refresh.");
	f.refreshProjectFn.mockImplementationOnce(async (request) => {
		await refreshGate.promise;
		return refreshFn(request);
	});
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn(false));
		await act(async () => {
			pending = readFn().confirmFn();
		});
		await act(async () => f.refreshFn());
		await vi.waitFor(() => expect(f.refreshProjectFn).toHaveBeenCalledOnce());
		await act(async () => {
			deletionGate.resolve();
			await pending;
		});
		expect(readFn()).toMatchObject({
			confirming: null,
			deleting: false,
			error: undefined,
		});
		expect(document.querySelector('[data-ui="StudioItemDeleteDialog"]')).toBeNull();
	} finally {
		deletionGate.resolve();
		await act(async () => {
			refreshGate.resolve();
			await pending;
		});
	}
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
