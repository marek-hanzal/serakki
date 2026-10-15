declare module "*.md?legal" {
	const document: import("~/legal-document/type/LegalDocumentContent").LegalDocumentContent;
	export default document;
}
