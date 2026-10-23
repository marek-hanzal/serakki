import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { expect, it } from "vitest";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { buildAndSaveStudioProjectFx } from "~/studio-build/fx/buildAndSaveStudioProjectFx";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { createDirectoryHarnessFn } from "~test/browser/fx/saveDirectoryFx.test/createDirectoryHarnessFn";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";

it("joins cancelled Build preparation including cleanup defects before any destination or media access", async () => {
	const started = Deferred.makeUnsafe<void>();
	const cancellation = new AbortController();
	const directory = createDirectoryHarnessFn();
	const cleanup = new Error("Preparation cleanup failed");
	let settled = false;
	const preparation = Deferred.succeed(started, undefined).pipe(
		Effect.andThen(Effect.never),
		Effect.ensuring(
			Effect.sync(() => {
				settled = true;
			}).pipe(Effect.andThen(Effect.die(cleanup))),
		),
	);
	const fiber = Effect.runFork(
		buildAndSaveStudioProjectFx({
			projectId: "selected-project",
			directory: directory.directory,
			signal: cancellation.signal,
			isCurrentFn: () => true,
			onProgressFn: () => {},
		}).pipe(
			Effect.provideService(StudioBuildRepository, {
				buildProjectFx: () => preparation,
				saveBuildVersionFx: () => Effect.die("Download must not change the version"),
			}),
			Effect.provideService(ProjectRepository, UnavailableStudioProjectRepository),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: Effect.die("Cancelled preparation must not acquire media"),
			}),
		),
	);
	await Effect.runPromise(Deferred.await(started));
	cancellation.abort();
	const exit = await Effect.runPromise(Fiber.await(fiber).pipe(Effect.timeout("2 seconds")));
	expect(settled).toBe(true);
	if (!Exit.isFailure(exit)) throw new Error("Cancelled preparation unexpectedly succeeded");
	expect(Cause.hasInterruptsOnly(exit.cause)).toBe(false);
	expect(
		exit.cause.reasons.some((reason) => Cause.isDieReason(reason) && reason.defect === cleanup),
	).toBe(true);
	expect(directory.files.size).toBe(0);
	expect([
		...directory.children.values(),
	]).toEqual([
		directory.previous,
	]);
});
