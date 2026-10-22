import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { readFileSync } from "node:fs";
import { Console, Effect, Logger } from "effect";
import { z } from "zod";
import { PackChannelSchema } from "../schema/PackChannelSchema";
import { writePackCatalogArtifactFx } from "../fx/writePackCatalogArtifactFx";

Effect.gen(function* () {
	const input = yield* Effect.try(() =>
		z
			.strictObject({
				output: z.string().min(1),
				channel: PackChannelSchema.shape.channel,
				storage: z.unknown(),
				revision: z.string().regex(/^[a-f0-9]{64}$/),
			})
			.parse(JSON.parse(readFileSync(0, "utf8"))),
	);
	const diagnostics = yield* Console.Console;
	// Storage timings use an explicit JSON logger; keep its console writes out of stdout's data protocol.
	const artifact = yield* writePackCatalogArtifactFx(input).pipe(
		Effect.provideService(Console.Console, {
			...diagnostics,
			log: (...values) => diagnostics.error(...values),
		}),
	);
	yield* Console.log(JSON.stringify(artifact));
}).pipe(Effect.scoped, Effect.provideService(Logger.LogToStderr, true), NodeRuntime.runMain());
