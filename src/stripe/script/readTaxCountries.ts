import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Console, Effect, Logger } from "effect";
import { readStripeTaxCountriesFn } from "../fn/readStripeTaxCountriesFn";

Effect.gen(function* () {
	const source = "https://docs.stripe.com/payments/managed-payments/tax-compliance.md";
	const document = yield* Effect.tryPromise(async (signal) => {
		const response = await fetch(source, {
			signal,
			redirect: "error",
		});
		if (!response.ok) throw new Error(`Stripe tax coverage returned HTTP ${response.status}`);
		const body = await response.text();
		if (body.length > 256_000) throw new Error("Unexpected Stripe tax coverage document size");
		return body.replace(/\r\n/g, "\n");
	}).pipe(Effect.timeout("20 seconds"));
	const countries = readStripeTaxCountriesFn(document);
	if (!countries)
		return yield* Effect.fail(
			new Error("Stripe tax coverage structure or policy changed; review before applying"),
		);
	yield* Console.log(
		JSON.stringify({
			source,
			countries,
		}),
	);
}).pipe(Effect.provideService(Logger.LogToStderr, true), NodeRuntime.runMain());
