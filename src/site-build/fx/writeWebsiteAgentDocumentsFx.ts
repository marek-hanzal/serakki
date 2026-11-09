import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";

/** Public agent references link to the canonical legal pages instead of repeating their text. */
export const writeWebsiteAgentDocumentsFx = Effect.fn("writeWebsiteAgentDocumentsFx")(function* (
	publicRoot: string,
) {
	const home = readHomeMarkdownFn();
	const documents = [
		[
			"llms.txt",
			readLlmsIndexFn(),
		],
		[
			"index.md",
			home,
		],
		[
			"llms-full.txt",
			home,
		],
	] as const;
	// All documents share one directory; cancellation after its settlement admits no writes.
	yield* Effect.tryPromise({
		try: () =>
			mkdir(publicRoot, {
				recursive: true,
			}),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	return yield* Effect.forEach(
		documents,
		([path, content]) =>
			Effect.tryPromise({
				try: () => writeFile(join(publicRoot, path), `${content.trim()}\n`, "utf8"),
				catch: (cause) => cause,
			}).pipe(Effect.uninterruptible),
		{
			concurrency: "unbounded",
			discard: true,
		},
	);
});

function readHomeMarkdownFn() {
	return [
		"# Serakki",
		`> ${homeProductFacts.description}`,
		`Canonical page: ${serakkiIdentity.origin}/\n\nThis is the factual text reference for the illustrated homepage.`,
		"## Play and experiment",
		homeProductFacts.playActions.join(" "),
		homeProductFacts.identity,
		homeProductFacts.personality,
		"Serakki and Mini are games built on interactions between the player, objects and creatures. Explore, combine items on a Board, discover recipes and run production. The website includes interactive Board, production and Studio previews; these require JavaScript. The native desktop game is a separate application.",
		"## Start your adventure",
		homeProductFacts.mini.invitation,
		`## ${homeProductFacts.mini.heading.lead} ${homeProductFacts.mini.heading.emphasis}`,
		homeProductFacts.autonomy.introduction,
		homeProductFacts.comparison.mini.description,
		homeProductFacts.comparison.mini.included,
		homeProductFacts.mini.steps,
		"## The full Serakki game",
		homeProductFacts.autonomy.title,
		homeProductFacts.autonomy.description,
		homeProductFacts.experienceFeatures
			.map((feature) => `- ${feature.title}: ${feature.description}`)
			.join("\n"),
		homeProductFacts.experienceStatus,
		homeProductFacts.comparison.serakki.terms,
		`## Serakki: ${homeProductFacts.outlook.title}`,
		homeProductFacts.outlook.description,
		"## Create and share worlds",
		homeProductFacts.studio.invent,
		homeProductFacts.studio.play,
		homeProductFacts.studio.share,
		"## Agents and MCP",
		homeProductFacts.agents.context,
		homeProductFacts.agents.create,
		homeProductFacts.agents.play,
		homeProductFacts.agents.inspect,
		"Desktop Studio includes agent connections and tools; playing and ordinary authoring do not require an agent. Artwork generation uses the connected agent's image tools; the Studio's MCP can import artwork, return actual artwork previews and capture Board screenshots.",
		"MCP runs only in local desktop Studio. The preview uses a temporary in-memory project without native project import, Build or filesystem access. The website's Boards are independent sessions; items cannot be transferred between them.",
		"## Creator and community",
		`[${serakkiIdentity.madeIn.label}](${serakkiIdentity.madeIn.href}).`,
		`Created by ${serakkiIdentity.author}.\n\n- [Discord](${serakkiIdentity.discord})\n- [YouTube](${serakkiIdentity.youtube})\n- [X](${serakkiIdentity.x})\n- [Contact support](${serakkiIdentity.contact})`,
		`[Credits](${serakkiIdentity.origin}/credits): Tools and resources used to make Serakki.`,
		"## Legal pages",
		`- [License](${serakkiIdentity.origin}/legal/license): Application end user license agreement.\n- [Terms of Service](${serakkiIdentity.origin}/legal/terms)\n- [Playtest Terms](${serakkiIdentity.origin}/legal/playtest): Historical terms of the public playtest.\n- [Privacy Policy](${serakkiIdentity.origin}/legal/privacy)`,
	].join("\n\n");
}

function readLlmsIndexFn() {
	return [
		"# Serakki",
		`> ${homeProductFacts.description}`,
		`This file indexes the homepage's Markdown reference and native legal documents. ${homeProductFacts.experienceStatus} Desktop Studio MCP capabilities are separate from the browser previews.`,
		"## Product",
		`- [Serakki knowledge](${serakkiIdentity.origin}/wiki/llms.txt): Player guides, Studio instructions, and practical examples.`,
		`- [Serakki homepage reference](${serakkiIdentity.origin}/index.md): The desktop editions, Studio, interactive examples and MCP.`,
		"## Optional",
		`- [Full homepage reference](${serakkiIdentity.origin}/llms-full.txt): The homepage's factual text; legal documents are linked separately.\n- [License](${serakkiIdentity.origin}/legal/license): Application end user license agreement, available as native HTML.\n- [Terms of Service](${serakkiIdentity.origin}/legal/terms): Available as native HTML.\n- [Playtest Terms](${serakkiIdentity.origin}/legal/playtest): Available as native HTML.\n- [Privacy Policy](${serakkiIdentity.origin}/legal/privacy): Available as native HTML.`,
	].join("\n\n");
}
