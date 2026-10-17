import eula from "../../../EULA.md?raw";
import terms from "../../../TERMS.md?raw";
import privacy from "../../../PRIVACY.md?raw";
import type { MailContent } from "../type/MailContent";

/** The same build publishes these canonical Markdown bytes on the website; no acceptance snapshot is stored. */
export const LegalMailAttachments: readonly MailContent.Attachment[] = [
	[
		"EULA.md",
		eula,
	],
	[
		"TERMS.md",
		terms,
	],
	[
		"PRIVACY.md",
		privacy,
	],
].map(([filename, content]) => ({
	filename,
	content: Buffer.from(content, "utf8").toString("base64"),
}));
