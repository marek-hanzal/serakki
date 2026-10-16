declare module "*.md?legal" {
	const document: import("~/legal-document/type/LegalDocumentContent").LegalDocumentContent;
	export const version: string;
	export default document;
}
