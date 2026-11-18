declare module "*.md?wiki-index" {
	const document: import("./WikiDocument").WikiDocument;
	export default document;
}

declare module "*.md?wiki-html" {
	const html: string;
	export default html;
}
