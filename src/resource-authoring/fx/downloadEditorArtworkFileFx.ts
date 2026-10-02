import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList } from "node:net";
import { Effect } from "effect";

import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";

// Node BlockList also matches IPv4 against IPv4-mapped IPv6 subnets.
// Keep the families separate so ::ffff:0:0/96 cannot reject every IPv4 host.
const blockedIpv4Addresses = new BlockList();
const blockedIpv6Addresses = new BlockList();
for (const [address, prefix] of [
	[
		"0.0.0.0",
		8,
	],
	[
		"10.0.0.0",
		8,
	],
	[
		"100.64.0.0",
		10,
	],
	[
		"127.0.0.0",
		8,
	],
	[
		"169.254.0.0",
		16,
	],
	[
		"172.16.0.0",
		12,
	],
	[
		"192.0.0.0",
		24,
	],
	[
		"192.0.2.0",
		24,
	],
	[
		"192.168.0.0",
		16,
	],
	[
		"198.18.0.0",
		15,
	],
	[
		"198.51.100.0",
		24,
	],
	[
		"203.0.113.0",
		24,
	],
	[
		"224.0.0.0",
		4,
	],
	[
		"240.0.0.0",
		4,
	],
] as const)
	blockedIpv4Addresses.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
	[
		"::",
		128,
	],
	[
		"::1",
		128,
	],
	[
		"::ffff:0:0",
		96,
	],
	[
		"2001:db8::",
		32,
	],
	[
		"fc00::",
		7,
	],
	[
		"fe80::",
		10,
	],
	[
		"ff00::",
		8,
	],
] as const)
	blockedIpv6Addresses.addSubnet(address, prefix, "ipv6");

const readPublicUrlFx = Effect.fn("readPublicArtworkUrlFx")(function* (
	url: URL,
	writeDiagnosticFx?: (body: string) => Effect.Effect<void, unknown, never>,
) {
	// biome-ignore-start lint/plugin/review-long-condition: Scheme, credentials, and port form one HTTPS admission boundary before DNS resolution.
	if (
		url.protocol !== "https:" ||
		url.username !== "" ||
		url.password !== "" ||
		(url.port !== "" && url.port !== "443")
	)
		return yield* Effect.fail(new Error("Artwork download requires a public HTTPS URL."));
	// biome-ignore-end lint/plugin/review-long-condition: Public URL admission ends here.
	const hostname = url.hostname.replace(/^\[|\]$/gu, "");
	const addresses = yield* Effect.tryPromise({
		try: () =>
			lookup(hostname, {
				all: true,
			}),
		catch: () => new Error("Artwork download host could not be resolved."),
	});
	const address = addresses.find(({ address, family }) =>
		family === 4
			? !blockedIpv4Addresses.check(address, "ipv4")
			: family === 6 &&
				/^[23]/u.test(address) &&
				!blockedIpv6Addresses.check(address, "ipv6"),
	);
	if (address === undefined) {
		const dnsAddresses =
			addresses
				.slice(0, 16)
				.map(({ address, family }) => `${address} (IPv${family})`)
				.join(", ") || "none";
		const omitted = addresses.length > 16 ? `, and ${addresses.length - 16} more` : "";
		if (writeDiagnosticFx !== undefined)
			yield* writeDiagnosticFx(
				`Host: ${JSON.stringify(hostname)}\nDNS addresses: ${dnsAddresses}${omitted}\nDecision: no public address`,
			).pipe(Effect.ignore);
		return yield* Effect.fail(new Error("Artwork download host is not public."));
	}
	return yield* Effect.tryPromise({
		try: (signal) =>
			new Promise<
				| {
						readonly type: "redirect";
						readonly location: string;
				  }
				| {
						readonly type: "file";
						readonly bytes: Buffer;
				  }
			>((resolveFn, rejectFn) => {
				const outgoing = request(
					url,
					{
						method: "GET",
						signal,
						timeout: 15_000,
						headers: {
							accept: "image/png,image/webp,image/avif",
						},
						lookup: (_hostname, options, callbackFn) => {
							if (options.all)
								return callbackFn(null, [
									address,
								]);
							callbackFn(null, address.address, address.family);
						},
					},
					(response) => {
						void (async () => {
							const status = response.statusCode ?? 0;
							if (
								[
									301,
									302,
									303,
									307,
									308,
								].includes(status)
							) {
								const location = response.headers.location;
								// This hop is finished; never drain an unused, unbounded body.
								response.destroy();
								if (location === undefined)
									throw new Error("Artwork download redirect has no location.");
								resolveFn({
									type: "redirect",
									location,
								});
								return;
							}
							if (status !== 200) {
								response.destroy();
								throw new Error(`Artwork download returned HTTP ${status}.`);
							}
							const declaredSize = Number(response.headers["content-length"]);
							if (declaredSize > VisualResourceLimits.maxBytes) {
								response.destroy();
								throw new Error("Artwork download exceeds the visual byte limit.");
							}
							let size = 0;
							const chunks: Buffer[] = [];
							for await (const chunk of response) {
								const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
								size += bytes.byteLength;
								if (size > VisualResourceLimits.maxBytes) {
									response.destroy();
									throw new Error(
										"Artwork download exceeds the visual byte limit.",
									);
								}
								chunks.push(bytes);
							}
							resolveFn({
								type: "file",
								bytes: Buffer.concat(chunks, size),
							});
						})().catch(rejectFn);
					},
				);
				outgoing.on("error", rejectFn);
				outgoing.on("timeout", () =>
					outgoing.destroy(new Error("Artwork download timed out.")),
				);
				outgoing.end();
			}),
		catch: (cause) => (cause instanceof Error ? cause : new Error("Artwork download failed.")),
	});
});

/** Downloads a bounded image from a pinned public HTTPS address, checking each redirect anew. */
export const downloadEditorArtworkFileFx = Effect.fn("downloadEditorArtworkFileFx")(
	(
		downloadUrl: string,
		writeDiagnosticFx?: (body: string) => Effect.Effect<void, unknown, never>,
	) =>
		Effect.gen(function* () {
			let url = yield* Effect.try({
				try: () => new URL(downloadUrl),
				catch: () => new Error("Artwork download URL is invalid."),
			});
			for (let redirect = 0; redirect <= 3; redirect++) {
				const response = yield* readPublicUrlFx(url, writeDiagnosticFx);
				if (response.type === "file") return response.bytes;
				if (redirect === 3)
					return yield* Effect.fail(
						new Error("Artwork download redirected too many times."),
					);
				url = yield* Effect.try({
					try: () => new URL(response.location, url),
					catch: () => new Error("Artwork download redirect URL is invalid."),
				});
			}
			return yield* Effect.fail(new Error("Artwork download redirected too many times."));
		}),
);
