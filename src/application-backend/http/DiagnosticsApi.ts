import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { z } from "zod";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecord";
import { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecord";
import {
	GameIncidentWriteSchema,
	type GameIncidentWrite,
} from "~/game-incident/schema/GameIncidentWrite";

export interface DiagnosticsApiEnvironment {
	readonly Variables: {
		readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
		readonly diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx">;
		readonly writeIncidentFx: (incident: GameIncidentWrite) => Effect.Effect<void, unknown>;
	};
}

/** Files use multipart transport; their game snapshot and report text stay ordinary JSON. */
export const DiagnosticsApi = new Hono<DiagnosticsApiEnvironment>()
	.post("/diagnostics/record", zValidator("json", DiagnosticRecordSchema), async (context) => {
		await context.get("runPromiseFn")(
			context.get("diagnostics").writeFx(context.req.valid("json")),
		);
		return context.json(null);
	})
	.post(
		"/diagnostics/application",
		zValidator("json", ApplicationLogRecordSchema),
		async (context) => {
			await context.get("runPromiseFn")(
				context.get("diagnostics").writeApplicationFx(context.req.valid("json")),
			);
			return context.json(null);
		},
	)
	.post(
		"/diagnostics/incident",
		zValidator(
			"form",
			z
				.object({
					metadata: z.string(),
					save: z.instanceof(File),
				})
				.strict(),
		),
		async (context) => {
			const { metadata, save } = context.req.valid("form");
			const incident = GameIncidentWriteSchema.parse({
				...GameIncidentWriteSchema.omit({
					saveBytes: true,
				}).parse(JSON.parse(metadata)),
				saveBytes: new Uint8Array(await save.arrayBuffer()),
			});
			await context.get("runPromiseFn")(context.get("writeIncidentFx")(incident));
			return context.json(null);
		},
	);
