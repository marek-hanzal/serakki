import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import { homeProductFacts } from "~/site-home/config/homeProductFacts";
import { siteIdentity } from "~/site-head/config/siteIdentity";

/** Public agent references link to the canonical legal pages instead of repeating their text. */
export const writeWebsiteAgentDocumentsFx = Effect.fn("writeWebsiteAgentDocumentsFx")(function* (
	publicRoot: string,
) {
	return yield* Effect.tryPromise({
		try: async () => {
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
			await Promise.all(
				documents.map(async ([path, content]) => {
					const target = join(publicRoot, path);
					await mkdir(dirname(target), {
						recursive: true,
					});
					await writeFile(target, `${content.trim()}\n`, "utf8");
				}),
			);
		},
		catch: (cause) => cause,
	});
});

function readHomeMarkdownFn(origin?: string) {
	const accountOrigin = (origin ?? siteIdentity.origin).replace(/\/+$/, "");
	return [
		"# Serakki",
		`> ${siteIdentity.description}`,
		`Canonical page: ${siteIdentity.origin}/\n\nThis is the factual text reference for the illustrated homepage.`,
		"## Play and experiment",
		homeProductFacts.playActions.join(" "),
		"Serakki is a data-driven economy game for browser and desktop. Combine items on a Board, discover recipes and run production. The website includes interactive Board, production and Editor previews; these require JavaScript. The native desktop game is a separate application.",
		"## Start with an account",
		homeProductFacts.account.invitation,
		`[Create an account](${accountOrigin}/register?return=${encodeURIComponent(homeProductFacts.account.destination)}). Registration leads to My Games, with separate Mini and Serakki sections; it does not buy a licence or claim a game automatically.`,
		`## ${homeProductFacts.account.heading.lead} ${homeProductFacts.account.heading.emphasis}`,
		homeProductFacts.comparison.mini.description,
		homeProductFacts.comparison.mini.assurance.description,
		"Claim Serakki Mini from your account at no cost, then play in your desktop browser. The full Serakki and its Editor are an optional, separate purchase. Registration does not grant access to the full game or a catalogue of other playable worlds.",
		"## The full Serakki game",
		homeProductFacts.experienceDescription
			.map((part) => (typeof part === "string" ? part : part.emphasis))
			.join(""),
		homeProductFacts.experienceFeatures
			.map((feature) => `- ${feature.title}: ${feature.description}`)
			.join("\n"),
		homeProductFacts.experienceStatus,
		`${homeProductFacts.experienceSteam}. The Steam store page is not linked yet.`,
		`## Serakki: ${homeProductFacts.comparison.serakki.outlook.title}`,
		homeProductFacts.comparison.serakki.outlook.description,
		"## Create and share worlds",
		homeProductFacts.editor.invent,
		homeProductFacts.editor.play,
		homeProductFacts.editor.share,
		"## Agents and MCP",
		homeProductFacts.agents.context,
		homeProductFacts.agents.create,
		homeProductFacts.agents.play,
		homeProductFacts.agents.inspect,
		"Agent tools are an optional authoring feature. Artwork generation uses the connected agent's image tools; the Editor's MCP can import artwork, return actual artwork previews and capture Board screenshots.",
		"MCP connections belong to the desktop Editor. The website's Editor preview uses a temporary in-memory project; it does not provide native project import, Build, filesystem access or an MCP server. The website's Boards are independent sessions; items cannot be transferred between them.",
		"## Return to your game",
		`[My Games](${accountOrigin}${homeProductFacts.account.destination}) offers separate Mini and Serakki entries. Mini requires claiming the welcome gift; Serakki opens only after purchase. [Sign in](${accountOrigin}/login?return=${encodeURIComponent(homeProductFacts.account.destination)}) if you already have an account. Playing is a desktop experience; you can register from any device.`,
		"## Creator and community",
		`[${siteIdentity.madeIn.label}](${siteIdentity.madeIn.href}).`,
		`Created by ${siteIdentity.author}.\n\n- [Discord](${siteIdentity.discord})\n- [YouTube](${siteIdentity.youtube})\n- [Contact support](${siteIdentity.contact})`,
		"## Legal pages",
		`- [License](${siteIdentity.origin}/legal/license): Application end user license agreement.\n- [Terms of Service](${siteIdentity.origin}/legal/terms)\n- [Privacy Policy](${siteIdentity.origin}/legal/privacy)`,
	].join("\n\n");
}

function readLlmsIndexFn(origin?: string) {
	const accountOrigin = (origin ?? siteIdentity.origin).replace(/\/+$/, "");
	return [
		"# Serakki",
		`> ${siteIdentity.description}`,
		`This file indexes the homepage's Markdown reference and native legal documents. ${homeProductFacts.experienceStatus} Desktop Editor MCP capabilities are separate from the browser previews.`,
		"## Product",
		`- [Serakki homepage reference](${siteIdentity.origin}/index.md): Account registration, the Mini welcome gift, the separately purchased full game and Editor, and optional community content and MCP.`,
		"## Enter Serakki",
		`- [Create an account](${accountOrigin}/register?return=${encodeURIComponent(homeProductFacts.account.destination)}): Claim Mini as a welcome gift. Access to the full Serakki and its Editor requires a separate purchase.`,
		`- [Sign in](${accountOrigin}/login?return=${encodeURIComponent(homeProductFacts.account.destination)}): Return to My Games.`,
		"## Optional",
		`- [Full homepage reference](${siteIdentity.origin}/llms-full.txt): The homepage's factual text; legal documents are linked separately.\n- [License](${siteIdentity.origin}/legal/license): Application end user license agreement, available as native HTML.\n- [Terms of Service](${siteIdentity.origin}/legal/terms): Available as native HTML.\n- [Privacy Policy](${siteIdentity.origin}/legal/privacy): Available as native HTML.`,
	].join("\n\n");
}
