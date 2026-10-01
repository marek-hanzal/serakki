import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createElectronProjectResourceUrlsFx } from "~/project-resource/fx/createElectronProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createElectronApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createElectronApplicationDiagnosticsFx";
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
					Effect.runSync(createElectronProjectResourceUrlsFx()),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createElectronApplicationDiagnosticsFx(() =>
							typeof window === "undefined" ? undefined : window.serakki?.diagnostics,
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
