import { fileURLToPath } from "node:url";

export const sourceAliases = {
	"~": fileURLToPath(new URL("./src", import.meta.url)),
	"~electron": fileURLToPath(new URL(".", import.meta.url)).replace(/[/\\]$/, ""),
	"~test": fileURLToPath(new URL("./test", import.meta.url)),
	"~game-route-tree": fileURLToPath(new URL("./src/_route.ts", import.meta.url)),
};
