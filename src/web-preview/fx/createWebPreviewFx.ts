import { Effect } from "effect";
import { Hono } from "hono";
import { join } from "node:path";
import { createStaticFrontendFx } from "./createStaticFrontendFx";

/** Hostnames preserve the hosted document boundaries and their exact static fallback policies. */
export const createWebPreviewFx = Effect.fn("createWebPreviewFx")(function* (
	outputDirectory: string,
) {
	const documents = new Map<string, Hono>();
	for (const target of [
		"site",
		"my",
		"game",
		"studio",
	] as const) {
		const document = yield* createStaticFrontendFx({
			directory: join(outputDirectory, target),
			target,
		});
		documents.set(
			target === "site" ? "serakki.localhost" : `${target}.serakki.localhost`,
			document,
		);
	}
	const app = new Hono();
	app.get("/__preview/health", (context) =>
		context.json({
			status: "ok",
		}),
	);
	app.all("*", (context) => {
		// Portless 0.7 bridges HTTP/2 authority through this header when HTTP/1.1 Host is absent.
		const hostname =
			context.req.header("x-forwarded-host")?.split(":")[0] ??
			new URL(context.req.url).hostname;
		const document = documents.get(hostname);
		return document ? document.fetch(context.req.raw) : context.notFound();
	});
	return app;
});
