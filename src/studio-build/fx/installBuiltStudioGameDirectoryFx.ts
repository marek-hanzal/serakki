import { Effect, SubscriptionRef } from "effect";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { StudioBuildMajorUpdateConfirmation } from "~/studio-build/type/StudioBuildMajorUpdateConfirmation";
import { readStudioBuildInstallPlanFn } from "~/studio-build/fn/readStudioBuildInstallPlanFn";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";

const matchesConfirmationFn = (
	actual: StudioBuildMajorUpdateConfirmation,
	candidate: StudioBuildMajorUpdateConfirmation | undefined,
) =>
	candidate !== undefined &&
	candidate.installedContentHash === actual.installedContentHash &&
	candidate.installedVersion === actual.installedVersion &&
	candidate.targetContentHash === actual.targetContentHash &&
	candidate.targetVersion === actual.targetVersion;

/** Admits, rereads, and installs one exact Studio Build against current catalog truth. */
export const installBuiltStudioGameDirectoryFx = Effect.fn("installBuiltStudioGameDirectoryFx")(
	function* ({
		artifact,
		catalog,
		confirmation,
	}: {
		readonly artifact: StudioProjectBuildSchema.Type;
		readonly catalog: GameDirectoryCatalog;
		readonly confirmation?: StudioBuildMajorUpdateConfirmation;
	}) {
		const contentHash = artifact.contentHash;
		if (contentHash === undefined)
			return yield* Effect.fail(
				new Error(
					"This build is available through Save as. Installation requires a native build.",
				),
			);
		const catalogState = yield* SubscriptionRef.get(catalog.state);
		if (catalogState.type !== "ready") {
			return yield* Effect.fail(new Error("Game catalog is not ready."));
		}
		const plan = readStudioBuildInstallPlanFn({
			games: catalogState.games,
			artifact: {
				projectId: artifact.projectId,
				version: artifact.version,
				contentHash,
			},
		});
		if (
			plan.confirmation !== undefined &&
			!matchesConfirmationFn(plan.confirmation, confirmation)
		) {
			return yield* Effect.fail(
				new Error("Updating across gameplay major versions requires confirmation."),
			);
		}
		return yield* catalog.installFx({
			packageId: artifact.projectId,
			expectedRevision: artifact.revision,
			contentHash,
			expectedCurrent: plan.expectedCurrent,
		});
	},
);
