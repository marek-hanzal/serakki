import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use, useLayoutEffect, useMemo } from "react";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match, P } from "ts-pattern";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import { GameValidationError } from "~studio/game-config-diagnostic/error/GameValidationError";
import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import { BuildCommandAtoms } from "~studio/studio-build/atom/BuildCommandAtoms";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";

type StudioBuildStatus = "building" | "not-built" | "stale" | "valid";

const emptyDiagnostics: ReadonlyArray<GameDiagnosticSchema.Type> = [];
const DismissedStudioBuildValidationAtom = Atom.family((_projectId: string) =>
	Atom.make<StudioProjectBuildSchema.Type | undefined>(undefined).pipe(Atom.keepAlive),
);

const readStudioBuildFailureFn = (
	error: unknown,
): useStudioBuildArtifactController.Failure | undefined =>
	match(error)
		.returnType<useStudioBuildArtifactController.Failure | undefined>()
		.with(undefined, () => undefined)
		.with(P.instanceOf(GameValidationError), (error) => ({
			type: "validation",
			diagnostics: error.diagnostics,
		}))
		.with(P.instanceOf(ProjectRepositoryError), (error) =>
			error.diagnostics === undefined
				? {
						type: "operational",
						detail: error.message,
					}
				: {
						type: "validation",
						diagnostics: error.diagnostics,
					},
		)
		.otherwise(() => ({
			type: "operational",
		}));

export namespace useStudioBuildArtifactController {
	export type Failure =
		| {
				readonly type: "validation";
				readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
		  }
		| {
				readonly type: "operational";
				readonly detail?: string;
		  };

	export interface Props {
		readonly canBuild: boolean;
		readonly version: VersionPartsSchema.Type;
		readonly project: ProjectPayloadSchema.Type;
	}

	export interface Output {
		readonly artifact?: StudioProjectBuildSchema.Type;
		readonly buildFn: () => void;
		readonly buildFailure?: useStudioBuildArtifactController.Failure;
		readonly buildPending: boolean;
		readonly buildStatus: StudioBuildStatus;
		readonly dismissValidationFn: () => void;
		readonly resetFn: () => void;
		readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
		readonly validationVisible: boolean;
	}
}

/** Owns Build settlement and current revision/replacement admission of its artifact. */
export const useStudioBuildArtifactController = ({
	canBuild,
	version,
	project,
}: useStudioBuildArtifactController.Props): useStudioBuildArtifactController.Output => {
	const registry = use(RegistryContext);
	const buildAtom = BuildCommandAtoms.build(project.projectId);
	const buildResult = useAtomValue(buildAtom);
	const runBuildFn = useAtomSet(buildAtom);
	const dismissedValidationAtom = DismissedStudioBuildValidationAtom(project.projectId);
	const dismissedValidation = useAtomValue(dismissedValidationAtom);
	const setDismissedValidationFn = useAtomSet(dismissedValidationAtom);
	const built =
		AsyncResult.isSuccess(buildResult) && !buildResult.waiting ? buildResult.value : undefined;
	const replacementEpoch = useAtomValue(StudioProjectReplacementEpochAtom(project.projectId));
	// This rendered intent can admit work only until its source or version is superseded.
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
			version,
			canBuild,
			replacementEpoch,
			registry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const artifact =
		built?.mountedRevision === project.revision &&
		built.mountedReplacementEpoch === replacementEpoch &&
		built.mountedVersion === formatVersionFn(project.version) &&
		built.artifact.projectId === project.projectId
			? built.artifact
			: undefined;
	const artifactStale = built !== undefined && artifact === undefined;
	const buildError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(buildResult));
	const buildFailure = readStudioBuildFailureFn(buildError);
	const diagnostics =
		buildFailure?.type === "validation"
			? buildFailure.diagnostics
			: (artifact?.diagnostics ?? emptyDiagnostics);
	const buildStatus = match({
		artifact,
		stale: artifactStale,
		waiting: buildResult.waiting,
	})
		.with(
			{
				waiting: true,
			},
			() => "building" as const,
		)
		.with(
			{
				artifact: P.nonNullable,
			},
			() => "valid" as const,
		)
		.with(
			{
				stale: true,
			},
			() => "stale" as const,
		)
		.otherwise(() => "not-built" as const);
	return {
		artifact,
		buildFn: () => {
			if (!owner.active || !canBuild || registry.get(buildAtom).waiting) return;
			runBuildFn({
				version,
			});
		},
		buildFailure,
		buildPending: buildResult.waiting,
		buildStatus,
		dismissValidationFn: () => {
			const current = registry.get(buildAtom);
			if (
				!owner.active ||
				artifact === undefined ||
				current !== buildResult ||
				current.waiting
			)
				return;
			setDismissedValidationFn(artifact);
		},
		diagnostics,
		resetFn: () => {
			const current = registry.get(buildAtom);
			if (!owner.active || current !== buildResult || current.waiting) return;
			registry.set(buildAtom, Atom.Reset);
			setDismissedValidationFn(undefined);
		},
		validationVisible: artifact === undefined || dismissedValidation !== artifact,
	};
};
