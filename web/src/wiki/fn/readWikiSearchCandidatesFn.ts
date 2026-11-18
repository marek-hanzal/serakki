import type { WikiDocument } from "../type/WikiDocument";

/** Browser and agent discovery rank the same section corpus through canonical Studio search. */
export const readWikiSearchCandidatesFn = (documents: readonly WikiDocument[]) =>
	documents.flatMap((document) =>
		document.sections.map((section) => ({
			terms: [
				section.title,
			],
			relatedTerms: [
				document.title,
				...section.path,
			],
			descriptionTerms: [
				section.text,
			],
			value: {
				document,
				section,
			},
		})),
	);
