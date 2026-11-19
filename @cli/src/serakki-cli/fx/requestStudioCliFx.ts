import { StudioRuntimeMetadataSchema } from "~cli/serakki-cli/schema/StudioRuntimeMetadataSchema";
import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import type { ZodType } from "zod";

/** Falls back only before dispatch, when no live application owns the endpoint. */
export const requestStudioCliFx = Effect.fn("requestStudioCliFx")(
	<Value>({
		runtimeMetadataPath,
		request,
		path = "/api/studio/cli-import",
		resultSchema,
	}: {
		readonly runtimeMetadataPath: string;
		readonly request: unknown;
		readonly path?: "/api/studio/cli-import" | "/api/studio/board";
		readonly resultSchema: ZodType<Value>;
	}) =>
		Effect.tryPromise({
			try: async (signal) => {
				let raw: string;
				try {
					raw = await readFile(runtimeMetadataPath, "utf8");
				} catch (cause) {
					if (
						isMatching(
							{
								code: "ENOENT",
							},
							cause,
						)
					)
						return null;
					throw cause;
				}
				const endpoint = StudioRuntimeMetadataSchema.parse(JSON.parse(raw));
				try {
					process.kill(endpoint.pid, 0);
				} catch (cause) {
					if (
						isMatching(
							{
								code: "ESRCH",
							},
							cause,
						)
					)
						return null;
					throw cause;
				}
				// After dispatch, an uncertain response must never retry through another writer.
				const response = await fetch(`http://127.0.0.1:${endpoint.port}${path}`, {
					method: "POST",
					signal,
					headers: {
						authorization: `Bearer ${endpoint.token}`,
						"content-type": "application/json",
					},
					body: JSON.stringify(request),
				});
				if (!response.ok)
					throw new Error(
						`Studio CLI request failed (${response.status}): ${await response.text()}`,
					);
				return resultSchema.parse(await response.json());
			},
			catch: (cause) => cause,
		}),
);
