import common from "./common";
import project from "./project";
import settings from "./settings";
import sidebar from "./sidebar";
import dashboard from "./dashboard";
import misc from "./misc";

export const RO: Record<string, string> = { ...common, ...project, ...settings, ...sidebar, ...dashboard, ...misc };
