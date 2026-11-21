import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { Effect } from "effect";
import { DiagnosticBatchSchema } from "~/diagnostics/schema/DiagnosticBatchSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";
export const diagnosticsBatchFn = createServerFn({
	method: "POST",
})
	.validator(DiagnosticBatchSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const { diagnostics } = yield* StudioLocalBackend;
				yield* Effect.forEach(
					data.records,
					(entry) =>
						entry.type === "application"
							? diagnostics.writeApplicationFx(entry.record)
							: diagnostics.writeFx(entry.record),
					{
						concurrency: 1,
						discard: true,
					},
				);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
