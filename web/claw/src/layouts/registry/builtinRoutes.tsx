/**
 * builtinRoutes.ts — host's built-in routes as data.
 *
 * Importing self-registers all builtins into routeRegistry. MainLayout's
 * `useRoutes()` snapshot returns them. Plugin routes are registered via
 * `LiteKnow.route.add(...)` into the same registry and treated uniformly.
 *
 * Lazy components use `lazyImportWithRetry` inline; eager pages (Chat,
 * CodingPage) are passed as ComponentType directly. The `/` redirect is a
 * named route with a tiny DefaultRedirect component so routeRegistry has a
 * single uniform shape.
 *
 * Naming convention mirrors builtinMenu: `core.<key>`.
 */
import { Suspense } from "react";
import { Navigate } from "react-router-dom";
import { Spin } from "antd";
import { useTranslation } from "react-i18next";
import { lazyImportWithRetry, lazyWithRetry } from "../../utils/lazyWithRetry";
import { useCodingMode } from "../../stores/codingModeStore";
import { routeRegistry } from "../../plugins/registry/store";
import type { Route } from "../../plugins/registry/types";
import { settingsLayoutWrapper } from "../../pages/Settings/SettingsPage/settingsLayoutWrapper";

// Eager pages
import Chat from "../../pages/Chat";
import CodingPage from "../../pages/Coding";

// Lazy pages
const ChannelsPage = lazyImportWithRetry("../../pages/Control/Channels");
const AutomationPage = lazyImportWithRetry("../../pages/Automation");
const MySkillsPage = lazyImportWithRetry("../../pages/Settings/MySkills");
const ToolsPage = lazyImportWithRetry("../../pages/Agent/Tools");
const WorkspacePage = lazyImportWithRetry("../../pages/Agent/Workspace");
const MCPPage = lazyImportWithRetry("../../pages/Agent/MCP");
const ModelsPage = lazyImportWithRetry("../../pages/Settings/Models");
const EnvironmentsPage = lazyImportWithRetry(
  "../../pages/Settings/Environments",
);
const SecurityPage = lazyImportWithRetry("../../pages/Settings/Security");
const TokenUsagePage = lazyImportWithRetry("../../pages/Settings/TokenUsage");
const VoiceTranscriptionPage = lazyImportWithRetry(
  "../../pages/Settings/VoiceTranscription",
);
const AgentsPage = lazyImportWithRetry("../../pages/Settings/Agents");
const DebugPage = lazyImportWithRetry("../../pages/Settings/Debug");
const BackupsPage = lazyImportWithRetry("../../pages/Settings/Backups");
const PluginManagerPage = lazyImportWithRetry(
  "../../pages/Settings/PluginManager",
);

// lazyImportWithRetry relies on a Vite glob — new files require a server restart.
// SettingsPage is a new page type; use lazyWithRetry for direct dynamic import.
const SettingsPageLazy = lazyWithRetry(
  () => import("../../pages/Settings/SettingsPage"),
  "Settings/SettingsPage/index",
);

/**
 * "/" lands here. Waits for useSyncCodingMode to populate the store before
 * deciding between /coding and /chat — see MainLayout.tsx history for why.
 */
function DefaultRedirect() {
  const { t } = useTranslation();
  const { codingMode, initialized } = useCodingMode();
  if (!initialized) {
    return (
      <Spin
        tip={t("common.loading")}
        style={{ display: "block", margin: "20vh auto" }}
      />
    );
  }
  return <Navigate to={codingMode ? "/coding" : "/chat"} replace />;
}

export const BUILTIN_ROUTES: Route[] = [
  { id: "core.root", path: "/", component: DefaultRedirect },
  { id: "core.chat", path: "/chat/*", component: Chat },
  { id: "core.coding", path: "/coding/*", component: CodingPage },
  { id: "core.channels", path: "/channels", component: ChannelsPage },
  { id: "core.automation", path: "/automation", component: AutomationPage },
  { id: "core.my-skills", path: "/my-skills", component: MySkillsPage },
  { id: "core.tools", path: "/tools", component: ToolsPage },
  { id: "core.mcp", path: "/mcp", component: MCPPage },
  { id: "core.workspace", path: "/workspace", component: WorkspacePage },
  { id: "core.agents", path: "/agents", component: AgentsPage },
  { id: "core.models", path: "/models", component: ModelsPage },
  {
    id: "core.environments",
    path: "/environments",
    component: EnvironmentsPage,
  },
  { id: "core.security", path: "/security", component: SecurityPage },
  { id: "core.token-usage", path: "/token-usage", component: TokenUsagePage },
  {
    id: "core.voice-transcription",
    path: "/voice-transcription",
    component: VoiceTranscriptionPage,
  },
  { id: "core.debug", path: "/debug", component: DebugPage },
  { id: "core.backups", path: "/backups", component: BackupsPage },
  {
    id: "core.settings-page",
    path: "/settings",
    component: SettingsPageLazy,
  },
  {
    id: "core.plugin-manager",
    path: "/plugin-manager",
    component: PluginManagerPage,
  },
];

routeRegistry.addBuiltin(BUILTIN_ROUTES);

// Wrap all settings sub-pages with SettingsLayout so the left sidebar
// stays visible when navigating between settings items.
const SETTINGS_ROUTE_IDS = [
  "core.agents",
  "core.models",
  "core.environments",
  "core.security",
  "core.token-usage",
  "core.backups",
  "core.voice-transcription",
  "core.debug",
  "core.plugin-manager",
];

for (const id of SETTINGS_ROUTE_IDS) {
  routeRegistry.wrap("core", id, settingsLayoutWrapper);
}

// Suspense imported above is used by lazyImportWithRetry consumers; ref keeps
// TS from tree-shaking the import in older bundler configs.
void Suspense;
