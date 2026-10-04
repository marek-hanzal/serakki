declare module "*.md?legal" {
	const document: import("./LegalDocumentContent").LegalDocumentContent;
	export default document;
}
