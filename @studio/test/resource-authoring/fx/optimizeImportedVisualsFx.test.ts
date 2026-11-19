import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
import { Cause, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { optimizeImportedVisualsFx } from "~studio/resource-authoring/fx/optimizeImportedVisualsFx";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

it("keeps accepted imports usable after rejection without hiding fatal optimization cleanup", async () => {
	const project = ProjectPayloadSchema.parse({
		projectId: "project",
		title: "Studio test",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 2,
		revision: 2,
		config: studioTestConfig,
		resources: studioTestResources,
	});
	const failure = new ProjectRepositoryError({
		operation: "optimize-resource",
		message: "Image could not be optimized.",
	});
	let cause = Cause.fail(failure);
	const readProjectFx = vi.fn(() => Effect.succeed(project));
	const optimizeFx = optimizeImportedVisualsFx({
		project,
		resourceUids: [
			StudioTestUids.waterArtwork,
		],
		optimizeFx: () => Effect.failCause(cause),
		readProjectFx,
	});
	expect(await Effect.runPromise(optimizeFx)).toBe(project);
	expect(readProjectFx).toHaveBeenCalledExactlyOnceWith(project.projectId);
	readProjectFx.mockClear();
	const defect = new Error("Worker cleanup failed.");
	cause = Cause.combine(Cause.combine(cause, Cause.die(defect)), Cause.interrupt(711));
	const exit = await Effect.runPromiseExit(optimizeFx);
	if (Exit.isSuccess(exit)) throw new Error("Fatal optimization cleanup was hidden.");
	const fatal = exit.cause.reasons[0];
	if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
		throw new Error("Mixed optimization Cause was reduced to a typed failure.");
	expect(fatal.defect.reasons.map(({ annotations: _, ...reason }) => reason)).toEqual(
		cause.reasons.map(({ annotations: _, ...reason }) => reason),
	);
	expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(failure);
	expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
	expect(readProjectFx).not.toHaveBeenCalled();
});
