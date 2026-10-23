import type { StudioBuildMajorUpdateConfirmation } from "~/studio-build/type/StudioBuildMajorUpdateConfirmation";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { readMajorFn as readGameVersionMajorFn } from "~/game-version/fn/readMajorFn";

interface StudioBuildInstallPlan {
	readonly confirmation?: StudioBuildMajorUpdateConfirmation;
	readonly expectedCurrent: Pick<
		GameDirectoryDescriptor,
		"packageId" | "contentHash" | "version"
	> | null;
}

/** Classifies one exact build against the effective canonical package catalog. */
export const readStudioBuildInstallPlanFn = ({
	games,
	artifact,
}: {
	readonly games: ReadonlyArray<GameDirectoryDescriptor>;
	readonly artifact: Pick<StudioProjectBuildSchema.Type, "projectId" | "version"> & {
		readonly contentHash: string;
	};
}): StudioBuildInstallPlan => {
	const installed = games.find(({ packageId }) => packageId === artifact.projectId);
	if (installed === undefined) {
		return {
			confirmation: undefined,
			expectedCurrent: null,
		} satisfies StudioBuildInstallPlan;
	}
	const installedVersion = readGameVersionMajorFn(installed.version);
	const nextVersion = readGameVersionMajorFn(artifact.version);
	return {
		expectedCurrent: {
			packageId: installed.packageId,
			contentHash: installed.contentHash,
			version: installed.version,
		},
		...(installedVersion.major === nextVersion.major
			? {}
			: {
					confirmation: {
						installedContentHash: installed.contentHash,
						installedVersion: installed.version,
						targetContentHash: artifact.contentHash,
						targetVersion: artifact.version,
					},
				}),
	};
};
