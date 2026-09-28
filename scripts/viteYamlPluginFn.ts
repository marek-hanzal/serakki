import type { Plugin } from "vite";
import { parse } from "yaml";

export const viteYamlPluginFn = (): Plugin => ({
	name: "serakki:yaml",
	transform(source, id) {
		if (!/\.ya?ml$/.test(id)) return null;
		return {
			code: `export default ${JSON.stringify(parse(source))};`,
			map: {
				mappings: "",
			},
		};
	},
});
