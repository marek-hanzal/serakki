import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";

/** Public agent references link to the canonical legal pages instead of repeating their text. */
// @PLAYTEST Update free-full-game copy and active Playtest Terms links in both generated agent indexes at phase exit.
export const writeWebsiteAgentDocumentsFx = Effect.fn("writeWebsiteAgentDocumentsFx")(function* (
	publicRoot: string,
) {
	const home = readHomeMarkdownFn(process.env.SERAKKI_APP_ORIGIN);
	const documents = [
		[
			"llms.txt",
			readLlmsIndexFn(process.env.SERAKKI_APP_ORIGIN),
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

function readHomeMarkdownFn(origin?: string) {
	const accountOrigin = (origin ?? serakkiIdentity.origin).replace(/\/+$/, "");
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
		homeProductFacts.account.invitation,
		`[Create an account](${accountOrigin}/register?return=${encodeURIComponent(homeProductFacts.account.destination)}). After verification and the welcome page, continue directly to Mini's claim. Registration does not buy a licence or claim a game automatically.`,
		`## ${homeProductFacts.account.heading.lead} ${homeProductFacts.account.heading.emphasis}`,
		homeProductFacts.autonomy.introduction,
		homeProductFacts.comparison.mini.description,
		homeProductFacts.comparison.mini.included,
		`Claim Serakki Mini from your account at no cost. ${homeProductFacts.experienceStatus} Registration does not grant access to the full game or a catalogue of other playable worlds.`,
		"## The full Serakki game",
		homeProductFacts.autonomy.title,
		homeProductFacts.autonomy.description,
		homeProductFacts.experienceFeatures
			.map((feature) => `- ${feature.title}: ${feature.description}`)
			.join("\n"),
		homeProductFacts.experienceStatus,
		homeProductFacts.comparison.serakki.terms,
		homeProductFacts.hosting.included,
		`${homeProductFacts.hosting.availability} [Terms of Service](${serakkiIdentity.origin}/legal/terms).`,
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
		"MCP runs only in local desktop Studio; Serakki does not provide a cloud MCP service. Browser Studio and the website's Studio preview do not host an MCP server. The preview uses a temporary in-memory project without native project import, Build or filesystem access. The website's Boards are independent sessions; items cannot be transferred between them.",
		"## Return to your game",
		`[Hub](${accountOrigin}/my/hub) offers separate Mini and Serakki entries. Claim Mini as a welcome gift, or claim Serakki with Studio during the free playtest. Claiming Serakki includes Mini without a separate claim. Existing owners retain access independently of current offers. [Sign in](${accountOrigin}/login?return=${encodeURIComponent("/my/hub")}) if you already have an account. Playing is a desktop experience; you can register from any device.`,
		"## Creator and community",
		`[${serakkiIdentity.madeIn.label}](${serakkiIdentity.madeIn.href}).`,
		`Created by ${serakkiIdentity.author}.\n\n- [Discord](${serakkiIdentity.discord})\n- [YouTube](${serakkiIdentity.youtube})\n- [X](${serakkiIdentity.x})\n- [Contact support](${serakkiIdentity.contact})`,
		`[Credits](${serakkiIdentity.origin}/credits): Tools and resources used to make Serakki.`,
		"## Legal pages",
		`- [License](${serakkiIdentity.origin}/legal/license): Application end user license agreement.\n- [Terms of Service](${serakkiIdentity.origin}/legal/terms)\n- [Playtest Terms](${serakkiIdentity.origin}/legal/playtest): Free temporary access and the planned account reset before Early Access.\n- [Privacy Policy](${serakkiIdentity.origin}/legal/privacy)`,
	].join("\n\n");
}

function readLlmsIndexFn(origin?: string) {
	const accountOrigin = (origin ?? serakkiIdentity.origin).replace(/\/+$/, "");
	return [
		"# Serakki",
		`> ${homeProductFacts.description}`,
		`This file indexes the homepage's Markdown reference and native legal documents. ${homeProductFacts.experienceStatus} Desktop Studio MCP capabilities are separate from the browser previews.`,
		"## Product",
		`- [Serakki knowledge](${serakkiIdentity.origin}/wiki/llms.txt): Studio workflows, engine reference, and canonical technical documentation.`,
		`- [Serakki homepage reference](${serakkiIdentity.origin}/index.md): Account registration, the Mini welcome gift, the full game and Studio with their current offer, and optional community content and MCP.`,
		"## Enter Serakki",
		`- [Create an account](${accountOrigin}/register?return=${encodeURIComponent(homeProductFacts.account.destination)}): Claim Mini as a welcome gift. ${homeProductFacts.experienceStatus}`,
		`- [Sign in](${accountOrigin}/login?return=${encodeURIComponent("/my/hub")}): Return to Hub.`,
		"## Optional",
		`- [Full homepage reference](${serakkiIdentity.origin}/llms-full.txt): The homepage's factual text; legal documents are linked separately.\n- [License](${serakkiIdentity.origin}/legal/license): Application end user license agreement, available as native HTML.\n- [Terms of Service](${serakkiIdentity.origin}/legal/terms): Available as native HTML.\n- [Playtest Terms](${serakkiIdentity.origin}/legal/playtest): Available as native HTML.\n- [Privacy Policy](${serakkiIdentity.origin}/legal/privacy): Available as native HTML.`,
	].join("\n\n");
}
