import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { z } from "zod";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";

export interface SaveApiEnvironment {
	readonly Variables: {
		readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
		readonly saves: GameSaveStorage;
	};
}

const KeySchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();

/** Saves remain opaque bytes; transport does not decode, rewrite or rotate them. */
export const SaveApi = new Hono<SaveApiEnvironment>()
	.get(
		"/saves/read",
		zValidator(
			"query",
			z
				.object({
					packageId: JsonIdSchema,
					slot: GameSaveSlotSchema.optional(),
				})
				.strict(),
		),
		async (context) => {
			const { packageId, slot } = context.req.valid("query");
			const bytes = await context.get("runPromiseFn")(
				context.get("saves").readFx(
					{
						packageId,
					},
					slot,
				),
			);
			if (bytes === null) return context.body(null, 204);
			return context.body(Uint8Array.from(bytes), 200, {
				"Content-Type": "application/octet-stream",
				"Cache-Control": "no-store",
			});
		},
	)
	.post(
		"/saves/write",
		zValidator(
			"query",
			z
				.object({
					packageId: JsonIdSchema,
					slot: z
						.enum([
							"current",
							"manual",
						])
						.optional(),
				})
				.strict(),
		),
		async (context) => {
			const { packageId, slot } = context.req.valid("query");
			await context.get("runPromiseFn")(
				context.get("saves").writeFx(
					{
						packageId,
					},
					new Uint8Array(await context.req.arrayBuffer()),
					slot,
				),
			);
			return context.json(null);
		},
	)
	.post(
		"/saves/restore",
		zValidator(
			"query",
			z
				.object({
					packageId: JsonIdSchema,
				})
				.strict(),
		),
		async (context) => {
			await context.get("runPromiseFn")(
				context.get("saves").restoreFx(
					{
						packageId: context.req.valid("query").packageId,
					},
					new Uint8Array(await context.req.arrayBuffer()),
				),
			);
			return context.json(null);
		},
	)
	.post("/saves/list", zValidator("json", KeySchema), async (context) =>
		context.json(
			await context.get("runPromiseFn")(
				context.get("saves").listFx(context.req.valid("json")),
			),
		),
	)
	.post("/saves/clear", zValidator("json", KeySchema), async (context) => {
		await context.get("runPromiseFn")(context.get("saves").clearFx(context.req.valid("json")));
		return context.json(null);
	});
