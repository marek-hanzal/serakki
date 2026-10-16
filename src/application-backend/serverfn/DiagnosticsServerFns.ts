import {
	localApplicationMiddleware,
	applicationRequestMiddleware,
} from "~/application-backend/middleware/applicationRequestMiddleware";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";
import { Effect } from "effect";
import { DiagnosticBatchSchema } from "~/application-diagnostics/schema/DiagnosticBatchSchema";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/server/runLocalBackendFn";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
export const diagnosticsBatchFn = createServerFn({
	method: "POST",
})
	.validator(DiagnosticBatchSchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const delivery = yield* DiagnosticDelivery;
				const diagnostics = delivery.diagnostics;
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
				persistence: false,
			},
		),
	);
export const diagnosticsIncidentFn = createServerFn({
	method: "POST",
})
	.validator(GameIncidentWriteSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const delivery = yield* DiagnosticDelivery;
				yield* delivery.writeIncidentFx(data);
			}),
			{
				settle: true,
			},
		),
	);
