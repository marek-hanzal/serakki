import { constantConditions } from "~test/condition/support/constantConditions";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createServer } from "node:http";
import { once } from "node:events";

const escapeXmlFn = (value: string) =>
	value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Exercises the real S3 SDK serializer and paginator against a small native HTTP boundary. */
export async function createFixtureFn() {
	const files = new Map<string, string>();
	const requests: string[] = [];
	const methods: string[] = [];
	const denied = new Set<string>();
	let reverseListings = false;
	const server = createServer((request, response) => {
		const url = new URL(request.url ?? "/", "http://storage.test");
		requests.push(url.pathname + url.search);
		methods.push(request.method ?? "");
		if (url.searchParams.get("list-type") === "2") {
			const roots = [
				...new Set(
					[
						...files.keys(),
					]
						.filter((key) => key.includes("/"))
						.map((key) => `${key.split("/")[0]}/`),
				),
			].sort();
			if (reverseListings) roots.reverse();
			const offset = Number(url.searchParams.get("continuation-token") ?? "0");
			const root = roots[offset];
			const more = offset + 1 < roots.length;
			response.setHeader("Content-Type", "application/xml");
			response.end(
				`<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${offset + 1}</NextContinuationToken>` : ""}${root === undefined ? "" : `<CommonPrefixes><Prefix>${escapeXmlFn(root)}</Prefix></CommonPrefixes>`}</ListBucketResult>`,
			);
			return;
		}
		const key = decodeURIComponent(url.pathname.replace(/^\/bucket\//, ""));
		const body = files.get(key);
		if (body === undefined || denied.has(key)) {
			response.writeHead(denied.has(key) ? 403 : 404, {
				"Content-Type": "application/xml",
			});
			response.end(
				`<Error><Code>${denied.has(key) ? "AccessDenied" : "NoSuchKey"}</Code></Error>`,
			);
			return;
		}
		response.writeHead(200, {
			"Content-Type": "application/json",
		});
		response.end(body);
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing fixture port.");
	return {
		files,
		requests,
		methods,
		denied,
		reverseListingsFn: () => {
			reverseListings = true;
		},
		endpoint: `http://127.0.0.1:${address.port}`,
		closeFn: async () => {
			server.closeAllConnections();
			await new Promise<void>((resolveFn, rejectFn) =>
				server.close((error) => (error ? rejectFn(error) : resolveFn())),
			);
		},
	};
}

export const packFn = (id: string, title = id) => ({
	projectId: id,
	version: "1.0",
	serakki: SerakkiAppVersion,
	projectRevision: 1,
	config: GameConfigSchema.parse({
		...constantConditions,
		materials: [],
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		meta: {
			id,
			title,
			board: {
				width: 1,
				height: 1,
			},
		},
		items: {},
		resources: {
			hero: "hero",
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "initial",
				title: "Initial",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
	}),
	resources: [
		{
			uid: "hero",
			type: "image",
			title: "Hero",
			size: 1,
			version: "a".repeat(64),
		},
	],
});
