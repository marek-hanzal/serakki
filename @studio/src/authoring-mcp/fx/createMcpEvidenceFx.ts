import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import {
	type McpServer,
	ResourceNotFoundError,
	ResourceTemplate,
} from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

const evidenceMimeType = "application/json";
const maxEntries = 16;
const maxEntryBytes = 256 * 1024;

/**
 * Owns immutable evidence for one MCP listener lifetime: at most 16 entries (oldest evicted)
 * of at most 256 KiB each. Publication requires the still-current project context epoch, so
 * evidence expires on eviction, project change or disabling Local MCP and never fails the
 * operation it describes; refusal is returned as `unavailable`.
 */
export const createMcpEvidenceFx = Effect.fn("createMcpEvidenceFx")(function* (
	kind: "validation-report" | "board-evidence" | "build-evidence" | "recipe-edit",
	readProjectContextFn: () => string | undefined,
	readProjectContextEpochFn: () => number,
) {
	const root = `serakki://${kind}`;
	const uriTemplate = kind === "board-evidence" ? "batch" : "r-{revision}";
	const listenerId = yield* yield* RuntimeIdentityFx;
	const entries = new Map<
		string,
		{
			epoch: number;
			projectId: string;
			name: string;
			text: string;
		}
	>();
	return {
		publishFx: ({ epoch, projectId, segment, name, text }) =>
			Effect.sync(() => {
				if (projectId !== readProjectContextFn() || epoch !== readProjectContextEpochFn())
					return {
						unavailable:
							"The active project changed before evidence could be published.",
					};
				if (Buffer.byteLength(text, "utf8") > maxEntryBytes)
					return {
						unavailable: "The captured evidence exceeds 256 KiB.",
					};
				const hash = createHash("sha256")
					.update(listenerId)
					.update("\0")
					.update(String(epoch))
					.update("\0")
					.update(text)
					.digest("hex");
				const uri = `${root}/${segment}/${hash}`;
				if (!entries.has(uri)) {
					if (entries.size === maxEntries) {
						const oldest = entries.keys().next().value;
						if (oldest !== undefined) entries.delete(oldest);
					}
					entries.set(uri, {
						epoch,
						projectId,
						name,
						text,
					});
				}
				return {
					uri,
				};
			}),
		registerFx: (server) =>
			Effect.sync(() => {
				server.registerResource(
					kind,
					new ResourceTemplate(`${root}/${uriTemplate}/{hash}`, {
						list: () => {
							const projectId = readProjectContextFn();
							const epoch = readProjectContextEpochFn();
							return {
								resources: Array.from(entries)
									.filter(
										([, entry]) =>
											entry.projectId === projectId && entry.epoch === epoch,
									)
									.map(([uri, { name }]) => ({
										name,
										uri,
									})),
							};
						},
					}),
					{
						mimeType: evidenceMimeType,
					},
					(uri) => {
						const entry = entries.get(uri.href);
						if (
							entry === undefined ||
							entry.projectId !== readProjectContextFn() ||
							entry.epoch !== readProjectContextEpochFn()
						)
							throw new ResourceNotFoundError(uri.href);
						return {
							contents: [
								{
									uri: uri.href,
									mimeType: evidenceMimeType,
									text: entry.text,
								},
							],
						};
					},
				);
			}),
	} satisfies createMcpEvidenceFx.Output;
});

export namespace createMcpEvidenceFx {
	export interface Output {
		readonly publishFx: (capture: {
			epoch: number;
			projectId: string;
			segment: string;
			name: string;
			text: string;
		}) => Effect.Effect<
			| {
					uri: string;
			  }
			| {
					unavailable: string;
			  }
		>;
		readonly registerFx: (server: McpServer) => Effect.Effect<void>;
	}
}
