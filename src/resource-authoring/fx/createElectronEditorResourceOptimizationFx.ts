import { Effect } from "effect";
import { z } from "zod";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { EditorProjectTransport } from "~electron/contract/editor/EditorProjectTransport";
import type { EditorResourceOptimizationService } from "~/resource-authoring/service/EditorResourceOptimization";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";

const optimizeResourcesResultSchema = z
	.object({
		optimizedResourceCount: z.number().int().nonnegative(),
		originalBytes: z.number().int().nonnegative(),
		optimizedBytes: z.number().int().nonnegative(),
		processedResourceCount: z.number().int().nonnegative(),
		project: ProjectPayloadSchema,
	})
	.strict();
const optimizeResourcesProgressSchema = z
	.object({
		completedResourceCount: z.number().int().nonnegative(),
		expectedRevision: z.number().int().nonnegative(),
		phase: z.enum([
			"optimizing",
			"saving",
		]),
		projectId: IdSchema,
		totalResourceCount: z.number().int().nonnegative(),
	})
	.strict();

const callFx = <Value, Parsed>(
	operation: ProjectRepositoryOperation,
	callFn: () => Promise<EditorProjectTransport.Result<Value>>,
	parseFn: (value: Value) => Parsed,
) =>
	invokeProjectTransportFx({
		callFn,
		operation,
		parseFn,
		requestMessage: "The editor IPC request failed.",
		responseMessage: "The editor IPC response is invalid.",
	});

/** Owns native SFX silent-edge trimming and its admitted progress stream. */
export const createElectronEditorResourceOptimizationFx = (
	readApiFn: () => Pick<
		SerakkiElectronApi.Api["editor"],
		"onOptimizeResourcesProgressFn" | "optimizeResourcesFn"
	>,
) =>
	Effect.gen(function* () {
		const admission = yield* ProjectWriteAdmission;
		const writeFx = <Value>(
			operation: ProjectRepositoryOperation,
			effect: Effect.Effect<Value, ProjectRepositoryError>,
		) => admission.admitWriteFx(operation, effect);
		return {
			optimizeResourcesFx: ({ onProgressFn, ...request }) =>
				writeFx(
					"optimize-resources",
					Effect.acquireUseRelease(
						Effect.sync(() =>
							onProgressFn === undefined
								? undefined
								: readApiFn().onOptimizeResourcesProgressFn((progress) => {
										const parsed =
											optimizeResourcesProgressSchema.safeParse(progress);
										if (!parsed.success) return;
										if (
											parsed.data.projectId === request.projectId &&
											parsed.data.expectedRevision ===
												request.expectedRevision
										)
											onProgressFn({
												completedResourceCount:
													parsed.data.completedResourceCount,
												phase: parsed.data.phase,
												totalResourceCount: parsed.data.totalResourceCount,
											});
									}),
						),
						() =>
							callFx(
								"optimize-resources",
								() => readApiFn().optimizeResourcesFn(request),
								(value) => optimizeResourcesResultSchema.parse(value),
							),
						(unsubscribeFn) => Effect.sync(() => unsubscribeFn?.()),
					),
				),
		} satisfies EditorResourceOptimizationService;
	});
