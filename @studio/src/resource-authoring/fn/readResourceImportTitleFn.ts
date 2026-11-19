export const readResourceImportTitleFn = (filename: string) =>
	filename
		.replace(/^.*[/\\]/u, "")
		.replace(/\.[^.]*$/, "")
		.replace(/([\p{Ll}\d])([\p{Lu}])/gu, "$1 $2")
		.replace(/([\p{Lu}])([\p{Lu}][\p{Ll}])/gu, "$1 $2")
		.replace(/[_.-]+/g, " ")
		.trim()
		.split(/\s+/u)
		.map((word) => `${word.charAt(0).toLocaleUpperCase()}${word.slice(1)}`)
		.join(" ");
