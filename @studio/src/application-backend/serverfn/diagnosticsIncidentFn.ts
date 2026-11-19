import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";
import { Effect } from "effect";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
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
