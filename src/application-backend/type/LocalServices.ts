import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { type ApplicationServices } from "~/application-backend/type/ApplicationServices";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";
export type LocalServices = ApplicationServices | LocalBackend | ProjectBackend | EditorMcpBackend;
