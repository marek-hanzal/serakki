import { Effect } from "effect";
import { publishWebFx } from "../fx/publishWebFx";
import { WebDeploymentSchema } from "../schema/WebDeploymentSchema";

try {
	const argumentsList = process.argv.slice(2);
	if (argumentsList.length > 1 || (argumentsList.length === 1 && argumentsList[0] !== "--plan"))
		throw new Error("Publisher supports only the optional --plan argument.");
	const config = WebDeploymentSchema.safeParse(
		JSON.parse(process.env.SERAKKI_WEB_DEPLOYMENT ?? "null"),
	);
	const apiKey = process.env.BUNNYNET_API_KEY;
	if (!config.success || !apiKey)
		throw new Error("Publisher configuration or Bunny API key is missing or invalid.");
	await Effect.runPromise(
		publishWebFx({
			config: config.data,
			apiKey,
			planOnly: argumentsList[0] === "--plan",
		}),
	);
} catch (cause) {
	console.error(
		"Web publication failed.",
		cause instanceof Error ? cause.message : "Unknown error",
	);
	process.exitCode = 1;
}
