import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import type { DiagnosticPathSchema } from "~studio/game-config-diagnostic/schema/DiagnosticPathSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { validateGameResourcesFn } from "~studio/game-config-validation/fn/validateGameResourcesFn";
import { validateItemKeyUidsFn } from "~studio/game-config-validation/fn/validateItemKeyUidsFn";
import { validateItemLineUidsFn } from "~studio/game-config-validation/fn/validateItemLineUidsFn";
import { validateLineContextsFn } from "~studio/game-config-validation/fn/validateLineContextsFn";
import { validateOutcomePositionsFn } from "~studio/game-config-validation/fn/validateOutcomePositionsFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

export namespace admitProjectConfigFx {
	export interface Props {
		readonly config: GameConfig;
		/** The accepted project this write replaces; the write keeps its resource inventory. */
		readonly previous?: Pick<ProjectPayloadSchema.Type, "config" | "resources">;
		readonly operation: ProjectRepositoryOperation;
	}
}

const provenance: GameSourceProvenance = {
	itemSourceById: new Map(),
};

const isErrorFn = ({ severity }: GameDiagnosticSchema.Type) =>
	severity === DiagnosticSeverityEnumSchema.enum.Error;

const readAuthoringDiagnosticsFn = (
	config: GameConfig,
	resources: ProjectPayloadSchema.Type["resources"],
) =>
	[
		...validateConfigReferencesFn({
			config,
			provenance,
		}),
		...validateLineContextsFn({
			config,
			provenance,
		}),
		...validateOutcomePositionsFn({
			config,
			provenance,
		}),
		...validateGameResourcesFn({
			config,
			provenance,
			resources: resources.map(({ uid, type }) => ({
				uid,
				type,
				path: `${type}/${uid}`,
			})),
		}).filter(
			(diagnostic) =>
				// A bake usage is addressed by its Material alone. The commit's Material preparation
				// generates those resources after admission and owns their absence or UID collision.
				!isMatching(
					{
						code: P.union(
							DiagnosticCodeEnumSchema.enum.ResourceMissing,
							DiagnosticCodeEnumSchema.enum.ResourceTypeMismatch,
						),
						path: [
							"materials",
							P.number,
						],
					},
					diagnostic,
				),
		),
	].filter(isErrorFn);

/** The authored shape diagnostic paths address: Items are keyed by their UID. */
const readPathRootFn = (config: GameConfig) => ({
	...config,
	items: Object.fromEntries(config.itemById),
});

/**
 * Walks one diagnostic path through the config it came from. An array index whose element owns a
 * `uid` becomes that UID; every other index becomes `null`, so removing an earlier entry at any
 * depth never renames a later pre-existing error. Equal keys are told apart by count.
 */
const readStablePathFn = (root: unknown, path: DiagnosticPathSchema.Type) => {
	const stable: Array<
		| string
		| null
		| {
				readonly uid: number;
		  }
	> = [];
	let value = root;
	for (const segment of path) {
		const parent = value;
		value =
			typeof parent === "object" && parent !== null
				? Reflect.get(parent, segment)
				: undefined;
		if (typeof segment === "string") stable.push(segment);
		else
			stable.push(
				Array.isArray(parent) &&
					isMatching(
						{
							uid: P.number,
						},
						value,
					)
					? {
							uid: value.uid,
						}
					: null,
			);
	}
	return stable;
};

/** Identifies one diagnostic across the accepted and the candidate config; messages carry titles and never take part. */
const readDiagnosticKeyFn = (root: unknown, diagnostic: GameDiagnosticSchema.Type) =>
	JSON.stringify([
		diagnostic.code,
		readStablePathFn(root, diagnostic.path),
		match(diagnostic)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				},
				({ reference, referenceId }) => [
					reference,
					referenceId,
				],
			)
			.with(
				{
					code: P.union(
						DiagnosticCodeEnumSchema.enum.ResourceMissing,
						DiagnosticCodeEnumSchema.enum.ResourceTypeMismatch,
						DiagnosticCodeEnumSchema.enum.ResourceDuplicate,
					),
				},
				({ resourceUid }) => [
					resourceUid,
				],
			)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				},
				({ issueCode }) => [
					issueCode,
				],
			)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.StartInvalid,
				},
				({ failureTag }) => [
					failureTag,
				],
			)
			.otherwise(() => []),
	]);

const readIntroducedDiagnosticsFn = (
	config: GameConfig,
	previous: NonNullable<admitProjectConfigFx.Props["previous"]>,
) => {
	const acceptedRoot = readPathRootFn(previous.config);
	const accepted = new Map<string, number>();
	for (const diagnostic of readAuthoringDiagnosticsFn(previous.config, previous.resources)) {
		const key = readDiagnosticKeyFn(acceptedRoot, diagnostic);
		accepted.set(key, (accepted.get(key) ?? 0) + 1);
	}
	// Candidate diagnostics beyond the accepted count of their key are the ones this write adds.
	const root = readPathRootFn(config);
	const introduced: GameDiagnosticSchema.Type[] = [];
	for (const diagnostic of readAuthoringDiagnosticsFn(config, previous.resources)) {
		const key = readDiagnosticKeyFn(root, diagnostic);
		const remaining = accepted.get(key) ?? 0;
		if (remaining > 0) accepted.set(key, remaining - 1);
		else introduced.push(diagnostic);
	}
	return introduced;
};

/**
 * The one Studio project write gate and the only owner of repository reference admission.
 * Identity errors (Item key/UID, duplicate Line UID) always reject. Every other authoring error
 * rejects only when the write introduces it relative to the accepted project, so unfinished
 * references never block an unrelated edit and a write can never strand a reference. Without an
 * accepted project (creating or opening one) only identity counts.
 */
export const admitProjectConfigFx = Effect.fn("admitProjectConfigFx")(function* ({
	config,
	previous,
	operation,
}: admitProjectConfigFx.Props) {
	const diagnostics = [
		...validateItemKeyUidsFn({
			config,
			provenance,
		}),
		...validateItemLineUidsFn({
			config,
			provenance,
		}),
		...(previous === undefined ? [] : readIntroducedDiagnosticsFn(config, previous)),
	];
	const first = diagnostics[0];
	if (first === undefined) return;
	return yield* Effect.fail(
		new ProjectRepositoryError({
			operation,
			message: `${formatDiagnosticPathFn(first.path)}: ${first.message}`,
			diagnostics,
		}),
	);
});
