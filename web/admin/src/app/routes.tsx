import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { WrappedLayout } from '@/components/Layout';
import { AuthGuard } from '@/components/AuthGuard';
import { LoginPage } from '@/features/auth';
import { DashboardPage } from '@/features/dashboard';
import { KnowledgeBasePage, KnowledgeBaseDetailPage } from '@/features/knowledge';
import { UsersPage } from '@/features/users';
import { ProfilePage, ChangePasswordPage } from '@/features/profile';
import { RecallTestPage } from '@/features/recall-test';
import { EvaluationPage } from '@/features/evaluation';
import { AgentPage, AgentCreatePage } from '@/features/agent';
import { McpToolsPage } from '@/features/mcp-tools';
import { SkillsPage } from '@/features/skills';
import { SkillReviewPage } from '@/features/skill-review';
import ApprovalPage from '@/pages/ApprovalPage/ApprovalPage';
import AiTeamPage from '@/pages/ExpertTeamPage/ExpertTeamPage';
import ExpertPage from '@/pages/ExpertTeamPage/ExpertTeamPage';
import DispatchRulePage from '@/pages/DispatchRulePage/DispatchRulePage';
import DefaultAgentPage from '@/pages/DefaultAgentPage/DefaultAgentPage';
import { ModelTrainingPage } from '@/features/model-training';
import { ModelManagementPage } from '@/features/model-management';
import { TaskManagementPage } from '@/features/task-management';
import { WorkflowPage } from '@/features/workflow';
import { ConnectorPage } from '@/features/connector';
import { OpenPlatformPage } from '@/features/open-platform';
import {
  EnterpriseSettingsPage,
  UsersSettingsPage,
  SecuritySettingsPage,
  NotificationSettingsPage,
  StorageSettingsPage,
  IntegrationSettingsPage,
  AuditLogSettingsPage,
  SystemInfoPage,
} from '@/features/settings';
import { NotFound } from '@/features/not-found';

const RoutesComponent = () => {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* 受保护的路由 - 需要登录 */}
      <Route element={<AuthGuard />}>
        <Route element={<WrappedLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="knowledge" element={<KnowledgeBasePage />} />
          <Route path="models" element={<ModelManagementPage />} />
          <Route path="tasks" element={<TaskManagementPage />} />
          <Route path="agent" element={<AgentPage />} />
          <Route path="agent/create" element={<AgentCreatePage />} />
          <Route path="agent/edit/:agentId" element={<AgentCreatePage />} />
          <Route path="mcp" element={<McpToolsPage />} />
          <Route path="skill" element={<SkillsPage />} />
          <Route path="skill-review" element={<SkillReviewPage />} />
          <Route path="approval" element={<ApprovalPage />} />
          <Route path="ai/teams" element={<AiTeamPage />} />
          <Route path="expert" element={<ExpertPage />} />
          <Route path="expert/:tab" element={<ExpertPage />} />
          <Route path="dispatch-rules" element={<Navigate to="/expert/dispatch-rules" replace />} />
          <Route path="default-agent" element={<DefaultAgentPage />} />
          <Route path="training" element={<ModelTrainingPage />} />
          <Route path="evaluation" element={<EvaluationPage />} />
          <Route path="recall-test" element={<RecallTestPage />} />
          <Route path="knowledge/:kbId" element={<KnowledgeBaseDetailPage />} />
          <Route path="workflow" element={<WorkflowPage />} />
          <Route path="connector" element={<ConnectorPage />} />
          <Route path="open-platform" element={<OpenPlatformPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="change-password" element={<ChangePasswordPage />} />

          {/* 设置中心路由 - 每个页面自己包含布局 */}
          <Route path="settings" element={<Navigate to="/settings/enterprise" replace />} />
          <Route path="settings/enterprise" element={<EnterpriseSettingsPage />} />
          <Route path="settings/users" element={<UsersSettingsPage />} />
          <Route path="settings/security" element={<SecuritySettingsPage />} />
          <Route path="settings/notification" element={<NotificationSettingsPage />} />
          <Route path="settings/storage" element={<StorageSettingsPage />} />
          <Route path="settings/integration" element={<IntegrationSettingsPage />} />
          <Route path="settings/audit" element={<AuditLogSettingsPage />} />
          <Route path="settings/system" element={<SystemInfoPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;