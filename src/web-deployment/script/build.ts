import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFileSync } from "node:fs";
import { Cause, Console, Effect, Logger } from "effect";
import { buildWebApplicationFx } from "../fx/buildWebApplicationFx";
import { WebBuildInputSchema } from "../schema/WebBuildInputSchema";

Effect.gen(function* () {
	const input = yield* Effect.try(() => readFileSync(0, "utf8"));
	const props = yield* Effect.try(() => WebBuildInputSchema.parse(JSON.parse(input)));
	// This entrypoint has a single invocation lifetime. Explicit toolchain inputs
	// survive; Terraform/SOPS credentials and ambient build overrides do not.
	const toolchain = Object.fromEntries(
		[
			"PATH",
			"HOME",
			"TMPDIR",
			"SystemRoot",
		].flatMap((name) =>
			process.env[name] === undefined
				? []
				: [
						[
							name,
							process.env[name],
						],
					],
		),
	);
	for (const name of Object.keys(process.env)) delete process.env[name];
	Object.assign(process.env, toolchain, {
		SERAKKI_HOST: "cloud",
		SERAKKI_WEB_ENVIRONMENT: props.environment,
		SERAKKI_APP_ORIGIN: props.origins.site,
		SERAKKI_ASSET_ORIGIN: props.origins.cdn,
		SERAKKI_PUBLIC_ORIGIN: props.origins.public,
		SERAKKI_PREMIUM_ORIGIN: props.origins.premium,
		SERAKKI_COMMUNITY_ORIGIN: props.origins.community,
		VITE_SERAKKI_STRIPE_CATALOG_URL: `${props.origins.cdn}/catalog/stripe.json`,
		VITE_SERAKKI_CATALOG_URLS: JSON.stringify([
			props.origins.public,
			props.origins.premium,
			props.origins.community,
		]),
	});
	const result = yield* buildWebApplicationFx(props);
	yield* Console.log(JSON.stringify(result));
}).pipe(
	Effect.tapCause((cause) => Console.error(Cause.pretty(cause))),
	Effect.provideService(Logger.LogToStderr, true),
	Effect.provide(NodeServices.layer),
	NodeRuntime.runMain({
		disableErrorReporting: true,
	}),
);
