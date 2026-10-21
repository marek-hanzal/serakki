import { expect, it } from "@effect/vitest";
import { Effect, SubscriptionRef } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createStudioBoardGameResourceFx } from "~/studio-board/fx/createStudioBoardGameResourceFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "./createStudioBoardGameResourceFx.release.test/failedCreationProject";

it.effect(
	"rejects a UI mode and Tick retained for a replaced Board even when project revision is unchanged",
	() =>
		Effect.gen(function* () {
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(ApplicationDiagnostics, {
					writeApplicationLogFx: () => Effect.void,
					writeDiagnosticRecordFx: () => Effect.void,
				}),
				Effect.provideService(ProjectResourceUrls, {
					openSessionFx: Effect.succeed({
						readUrlFn: () => "test:board",
					}),
				}),
			);
			try {
				yield* owner.syncFx(project);
				const first = yield* SubscriptionRef.get(owner.state);
				if (first.type !== "ready") throw Error("Missing first Board.");
				yield* owner.resetFx(project, first.resource.game);
				const next = yield* SubscriptionRef.get(owner.state);
				if (next.type !== "ready") throw Error("Missing replacement Board.");
				expect(next.resource.game).not.toBe(first.resource.game);
				yield* owner.setModeFx("manual", first.resource.game);
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(false);
				const snapshot = next.resource.game.getSnapshotFn();
				const result = yield* owner
					.runCommandsFx(
						project,
						[
							{
								id: "late-tick",
								type: "tick",
								data: {
									elapsedMs: 100,
								},
							},
						],
						undefined,
						first.resource.game,
					)
					.pipe(Effect.exit);
				expect(result._tag).toBe("Failure");
				expect(next.resource.game.getSnapshotFn()).toBe(snapshot);
				yield* owner.setModeFx("manual", next.resource.game);
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
			} finally {
				yield* owner.shutdownFx;
			}
		}),
);
