import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { Effect } from "effect";
import { DiagnosticBatchSchema } from "~/application-diagnostics/schema/DiagnosticBatchSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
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
				const { diagnostics } = yield* LocalBackend;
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
