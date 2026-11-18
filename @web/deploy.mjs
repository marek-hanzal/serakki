// Terraform starts the website compiler from the repository root.
import { fileURLToPath } from "node:url";
import { register } from "tsx/esm/api";

register({
	tsconfig: fileURLToPath(new URL("tsconfig.json", import.meta.url)),
});
await import("./src/web-deployment/script/build.ts");
