import { Cause, Effect, Exit, Option } from "effect";
import { describe, expect, it } from "vitest";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import {
	project,
	runRefresh,
} from "~test/authoring-session/fx/refreshStudioProjectFx.test/fixture";

describe("refreshStudioProjectFx", () => {
	it("hard-discards drafts only after the filesystem refresh succeeds", async () => {
		const result = await runRefresh();
		expect(Exit.isSuccess(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"discard",
			"board-publish-7",
			"board-sync-7",
		]);
		expect(result.published?.revision).toBe(7);
		expect(result.replacementEpoch).toBe(1);
	});

	it("replaces drafts, Board and UI projections even when the disk revision is unchanged", async () => {
		const result = await runRefresh("unchanged");
		expect(Exit.isSuccess(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"discard",
			"board-publish-9",
			"board-sync-9",
		]);
		expect(result.published?.revision).toBe(project.revision);
		expect(result.replacementEpoch).toBe(1);
	});

	it("returns a renamed project for route replacement without publishing under the old ID", async () => {
		const result = await runRefresh("renamed");
		expect(Exit.isSuccess(result.exit)).toBe(true);
		if (Exit.isSuccess(result.exit))
			expect(result.exit.value.project.projectId).toBe("project-two");
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"discard",
		]);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("preserves drafts and the mounted project when MCP refuses an external identity change", async () => {
		const result = await runRefresh("renamed", undefined, undefined, false);
		expect(Exit.isFailure(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"board-sync-9",
		]);
		expect(result.published?.projectId).toBe(project.projectId);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("restores the mounted Board when filesystem refresh fails", async () => {
		const result = await runRefresh("failure");
		expect(Exit.isFailure(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"board-sync-9",
		]);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("preserves a mixed Board recovery Cause after a typed filesystem refresh rejection", async () => {
		const rejection = new Error("Board recovery rejected");
		const defect = new Error("Board recovery defect");
		const cause = Cause.combine(Cause.fail(rejection), Cause.die(defect));
		const result = await runRefresh("failure", undefined, cause);
		if (Exit.isSuccess(result.exit)) throw new Error("Expected Board recovery failure.");
		expect(
			result.exit.cause.reasons
				.filter(Cause.isDieReason)
				.some((reason) => reason.defect === defect),
		).toBe(true);
		expect(
			result.exit.cause.reasons
				.filter(Cause.isFailReason)
				.some((reason) => reason.error === rejection),
		).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"board-sync-9",
		]);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("reports replacement ownership collisions without touching mounted state", async () => {
		const writeAdmission = Effect.runSync(createProjectWriteAdmissionFx);
		const releaseFx = Effect.runSync(
			writeAdmission.acquireReplacementFx("rename-project", () => false),
		);
		try {
			const result = await runRefresh("same", writeAdmission);
			expect(Exit.isFailure(result.exit)).toBe(true);
			if (Exit.isFailure(result.exit)) {
				expect(Cause.hasDies(result.exit.cause)).toBe(false);
				expect(Option.isSome(Cause.findErrorOption(result.exit.cause))).toBe(true);
			}
			expect(result.events).toEqual([]);
			expect(result.published?.revision).toBe(9);
			expect(result.replacementEpoch).toBe(0);
		} finally {
			Effect.runSync(releaseFx);
		}
	});
});

it("rejects unavailable refresh before releasing the mounted Board or drafts", async () => {
	const result = await runRefresh("unavailable");
	expect(Exit.isFailure(result.exit)).toBe(true);
	if (Exit.isFailure(result.exit))
		expect(Option.getOrUndefined(Cause.findErrorOption(result.exit.cause))).toMatchObject({
			_tag: "StudioProjectRepositoryError",
			operation: "refresh-project",
		});
	expect(result.events).toEqual([]);
	expect(result.published?.revision).toBe(9);
	expect(result.replacementEpoch).toBe(0);
});
