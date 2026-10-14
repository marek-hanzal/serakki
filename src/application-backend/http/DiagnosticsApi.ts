import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { z } from "zod";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import { DiagnosticBatchSchema } from "~/application-diagnostics/schema/DiagnosticBatchSchema";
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
	.post("/diagnostics/batch", zValidator("json", DiagnosticBatchSchema), async (context) => {
		const diagnostics = context.get("diagnostics");
		await context.get("runPromiseFn")(
			Effect.forEach(
				context.req.valid("json").records,
				(entry) =>
					entry.type === "application"
						? diagnostics.writeApplicationFx(entry.record)
						: diagnostics.writeFx(entry.record),
				{
					concurrency: 1,
					discard: true,
				},
			),
		);
		return context.json(null);
	})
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
