import { serveStatic } from "@hono/node-server/serve-static";
import { Effect } from "effect";
import { Hono } from "hono";
import { extname } from "node:path";

/** Mirrors Bunny's document-only fallback after checking actual prerendered files and assets. */
export const createStaticFrontendFx = Effect.fn("createStaticFrontendFx")(function* ({
	directory,
	target,
}: {
	readonly directory: string;
	readonly target: "site" | "my" | "game" | "studio";
}) {
	const app = new Hono();
	app.use(
		"*",
		serveStatic({
			root: directory,
		}),
	);
	app.get("*", (context, nextFn) => {
		const path = context.req.path;
		if (target === "site" || extname(path) !== "") return nextFn();
		return serveStatic({
			root: directory,
			path: "_shell.html",
		})(context, nextFn);
	});
	return app;
});
