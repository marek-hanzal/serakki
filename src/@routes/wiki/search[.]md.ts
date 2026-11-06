import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { readWikiSearchMarkdownFx } from "~/wiki/fx/readWikiSearchMarkdownFx";

const headers = {
	"Content-Type": "text/markdown; charset=utf-8",
	"Cache-Control": "no-store",
	"X-Content-Type-Options": "nosniff",
};

export const Route = createFileRoute("/wiki/search.md")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const parameters = new URL(request.url).searchParams;
				const query = parameters.get("q")?.trim() ?? "";
				const limit = Number(parameters.get("limit") ?? 6);
				const validQuery = query.length >= 1 && query.length <= 250;
				const validLimit = Number.isInteger(limit) && limit >= 1 && limit <= 12;
				if (!validQuery || !validLimit)
					return new Response(
						"# Search Serakki knowledge\n\nUse `/wiki/search.md?q=production&limit=6`. `q` must contain 1–250 characters; `limit` must be an integer from 1 to 12. Responses contain up to 16 KiB of selected Markdown sections.\n",
						{
							status: 400,
							headers,
						},
					);
				const markdown = await Effect.runPromise(readWikiSearchMarkdownFx(query, limit), {
					signal: request.signal,
				});
				return new Response(markdown, {
					headers,
				});
			},
		},
	},
});
