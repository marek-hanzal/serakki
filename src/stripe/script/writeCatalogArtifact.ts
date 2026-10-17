import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { readFileSync } from "node:fs";
import { Console, Effect, Logger } from "effect";
import { z } from "zod";
import { writeStripeCatalogArtifactFx } from "../fx/writeStripeCatalogArtifactFx";

Effect.gen(function* () {
	const input = yield* Effect.try(() =>
		z
			.strictObject({
				output: z.string().min(1),
				products: z.unknown(),
			})
			.parse(JSON.parse(readFileSync(0, "utf8"))),
	);
	const artifact = yield* writeStripeCatalogArtifactFx(input);
	yield* Console.log(JSON.stringify(artifact));
}).pipe(Effect.provideService(Logger.LogToStderr, true), NodeRuntime.runMain());
