/** Fully rendered content; attachment bodies are the provider's base64 wire representation. */
export interface MailContent {
	readonly subject: string;
	readonly html: string;
	readonly text: string;
	readonly attachments?: readonly MailContent.Attachment[];
}

export namespace MailContent {
	export interface Attachment {
		readonly filename: string;
		readonly content: string;
	}
}
