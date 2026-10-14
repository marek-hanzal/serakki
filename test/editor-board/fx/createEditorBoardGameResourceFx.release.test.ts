import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Effect, SubscriptionRef } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";

import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { failedCreationProject } from "~test/editor-board/fx/createEditorBoardGameResourceFx.release.test/failedCreationProject";

describe("createEditorBoardGameResourceFx release", () => {
	it.effect("clears a failed creation when routed ownership is released", () =>
		Effect.gen(function* () {
			const creationError = new Error("editor game creation failed");
			const createResourceFx = vi.fn(() => Effect.fail(creationError));
			const owner = yield* createEditorBoardGameResourceFx({
				createResourceFx,
			}).pipe(
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);

			yield* owner.syncFx(failedCreationProject);
			expect((yield* SubscriptionRef.get(owner.state)).type).toBe("failed");

			yield* owner.releaseCurrentFx;
			yield* owner.releaseCurrentFx;
			expect(yield* SubscriptionRef.get(owner.state)).toEqual({
				type: "idle",
			});
			expect(createResourceFx).toHaveBeenCalledOnce();
		}),
	);
});
