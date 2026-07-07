import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Input, Modal, Select, Spin, Tag, message, Dropdown } from "antd";
import { PlusOutlined, ReloadOutlined, SendOutlined, DeleteOutlined, ImportOutlined, UploadOutlined, FormOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { getUserInfo } from "@/api/config";
import { skillApi } from "@/api/modules/skill";
import { skillBindingApi, type EffectiveSkill, type SkillBinding } from "@/api/modules/skill";
import { UploadSkillModal } from "./UploadSkillModal";
import styles from "./index.module.less";

type TabKey = "installed" | "market";

interface SkillOption {
  id: number;
  name: string;
  displayName?: string;
}

const skillMarkets = [
  { key: "skills.sh", name: "Skills.sh", homepage: "https://skills.sh" },
  { key: "clawhub", name: "ClawHub", homepage: "https://clawhub.ai" },
  { key: "skillsmp", name: "SkillsMP", homepage: "https://skillsmp.com" },
  { key: "lobehub", name: "LobeHub", homepage: "https://lobehub.com/it/skills" },
  { key: "lobehub-market", name: "LobeHub Market", homepage: "https://market.lobehub.com" },
  { key: "github", name: "GitHub", homepage: "https://github.com" },
  { key: "modelscope", name: "ModelScope", homepage: "https://modelscope.cn/skills" },
];

export default function MySkillsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = getUserInfo();
  const userId = user?.id != null ? Number(user.id) : 1;

  const [effective, setEffective] = useState<EffectiveSkill[]>([]);
  const [installed, setInstalled] = useState<SkillBinding[]>([]);
  const [loading, setLoading] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [skillOptions, setSkillOptions] = useState<SkillOption[]>([]);
  const [form, setForm] = useState<{ skillId?: number; provenance: "enterprise" | "personal" }>({
    provenance: "personal",
  });
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("installed");
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [eff, all] = await Promise.all([
        skillBindingApi.listEffective(userId),
        skillBindingApi.listInstalled(),
      ]);
      setEffective(eff);
      setInstalled(all);
    } catch (e: any) {
      message.error(e?.message || t("common.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const openInstall = async () => {
    setInstallOpen(true);
    setForm({ provenance: "personal" });
    try {
      const all = await skillApi.listSkills();
      const installedIds = new Set(installed.map((b) => b.skillId));
      setSkillOptions(
        all
          .filter((s) => !installedIds.has(Number((s as any).id)))
          .map((s) => ({
            id: Number((s as any).id),
            name: (s as any).name,
            displayName: (s as any).displayName,
          })),
      );
    } catch (e: any) {
      message.error(e?.message || t("mySkills.loadSkillListFailed"));
    }
  };

  const handleInstall = async () => {
    if (!form.skillId) {
      message.warning(t("mySkills.selectSkill"));
      return;
    }
    setSubmitting(true);
    try {
      await skillBindingApi.install({
        skillId: form.skillId,
        provenance: form.provenance,
        userId: form.provenance === "personal" ? userId : null,
      });
      message.success(t("mySkills.installSuccess"));
      setInstallOpen(false);
      refresh();
    } catch (e: any) {
      message.error(e?.message || t("mySkills.installFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUninstall = async (bindingId: number) => {
    Modal.confirm({
      title: t("mySkills.uninstallConfirm"),
      onOk: async () => {
        try {
          await skillBindingApi.uninstall(bindingId);
          message.success(t("mySkills.uninstallSuccess"));
          refresh();
        } catch (e: any) {
          message.error(e?.message || t("mySkills.uninstallFailed"));
        }
      },
    });
  };

  const handleSubmitReview = async (bindingId: number) => {
    let reason = "";
    Modal.confirm({
      title: t("mySkills.submitReview"),
      content: <Input.TextArea onChange={(e) => (reason = e.target.value)} rows={3} />,
      onOk: async () => {
        try {
          await skillBindingApi.submitReview(bindingId, reason);
          message.success(t("mySkills.submitReviewSuccess"));
          refresh();
        } catch (e: any) {
          message.error(e?.message || t("mySkills.submitReviewFailed"));
        }
      },
    });
  };

  const handleCreateFromConversation = () => {
    sessionStorage.setItem("liteknow_pending_skill_creator", "true");
    sessionStorage.setItem(
      "liteknow_skill_creator_input",
      t("mySkills.skillCreatorPrompt"),
    );
    navigate("/chat");
  };

  const findBindingId = (skillId: number, provenance: "enterprise" | "personal") => {
    const b = installed.find(
      (x) => x.skillId === skillId && x.provenance === provenance,
    );
    return b?.id;
  };

  const getSkillIcon = (name: string) => {
    return name.charAt(0).toUpperCase();
  };

  const addItems = [
    {
      key: "upload",
      label: t("mySkills.uploadZip"),
      icon: <UploadOutlined />,
      onClick: () => setUploadModalOpen(true),
    },
    {
      key: "create",
      label: t("mySkills.createFromConversation"),
      icon: <FormOutlined />,
      onClick: handleCreateFromConversation,
    },
  ];

  return (
    <Spin spinning={loading}>
      <div className={styles.skillsPage}>
        {/* Header */}
        <div className={styles.pageHeader}>
          <div className={styles.headerLeft}>
            <h1 className={styles.pageTitle}>{t("mySkills.title")}</h1>
            <p className={styles.pageSubtitle}>{t("mySkills.description")}</p>
          </div>
          <div className={styles.headerRight}>
            <Button icon={<ReloadOutlined />} onClick={refresh}>
              {t("common.refresh")}
            </Button>
            <Dropdown menu={{ items: addItems }} trigger={["click"]}>
              <Button type="primary" icon={<PlusOutlined />}>
                {t("mySkills.addSkill")}
              </Button>
            </Dropdown>
          </div>
        </div>

        {/* Tabs */}
        <div className={styles.tabsBar}>
          <div className={styles.tabsLeft}>
            <button
              className={`${styles.tabBtn} ${activeTab === "installed" ? styles.tabBtnActive : ""}`}
              onClick={() => setActiveTab("installed")}
            >
              {t("mySkills.installed")}
              {effective.length > 0 && (
                <span className={styles.tabBadge}>{effective.length}</span>
              )}
            </button>
            <button
              className={`${styles.tabBtn} ${activeTab === "market" ? styles.tabBtnActive : ""}`}
              onClick={() => setActiveTab("market")}
            >
              {t("mySkills.market")}
            </button>
          </div>
        </div>

        {/* Installed Tab */}
        {activeTab === "installed" && (
          <div className={styles.content}>
            {effective.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyTitle}>{t("mySkills.emptyTitle")}</div>
                <div className={styles.emptyDesc}>{t("mySkills.emptyDesc")}</div>
                <Dropdown menu={{ items: addItems }} trigger={["click"]}>
                  <Button type="primary" icon={<PlusOutlined />}>
                    {t("mySkills.addSkill")}
                  </Button>
                </Dropdown>
              </div>
            ) : (
              <div className={styles.skillsList}>
                {effective.map((skill) => (
                  <div key={`${skill.skillId}-${skill.provenance}`} className={styles.skillRow}>
                    <div className={styles.rowLeft}>
                      <div className={styles.skillIcon}>{getSkillIcon(skill.name)}</div>
                      <div className={styles.rowInfo}>
                        <div className={styles.rowName}>
                          {skill.displayName || skill.name}
                          <Tag color={skill.provenance === "personal" ? "blue" : "gold"}>
                            {skill.sourceLabel}
                          </Tag>
                        </div>
                        {skill.description && (
                          <div className={styles.rowDesc}>{skill.description}</div>
                        )}
                      </div>
                    </div>
                    <div className={styles.rowRight}>
                      {skill.canSubmitForReview && (
                        <Button
                          size="small"
                          icon={<SendOutlined />}
                          onClick={() => {
                            const bid = findBindingId(skill.skillId, skill.provenance);
                            if (bid) handleSubmitReview(bid);
                          }}
                        >
                          {t("mySkills.submitReview")}
                        </Button>
                      )}
                      {skill.removable && (
                        <Button
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => {
                            const bid = findBindingId(skill.skillId, skill.provenance);
                            if (bid) handleUninstall(bid);
                          }}
                        >
                          {t("mySkills.uninstall")}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Market Tab */}
        {activeTab === "market" && (
          <div className={styles.content}>
            <div className={styles.marketHeader}>
              <h2 className={styles.marketTitle}>{t("mySkills.market")}</h2>
              <p className={styles.marketDesc}>{t("mySkills.marketDesc")}</p>
            </div>
            <div className={styles.marketSourcesGrid}>
              {skillMarkets.map((market) => (
                <a
                  key={market.key}
                  href={market.homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.marketSourceCard}
                >
                  <div className={styles.marketSourceIcon}>
                    <ImportOutlined />
                  </div>
                  <div className={styles.marketSourceInfo}>
                    <div className={styles.marketSourceName}>{market.name}</div>
                    <div className={styles.marketSourceUrl}>{market.homepage}</div>
                  </div>
                </a>
              ))}
            </div>
            <div className={styles.marketImportSection}>
              <Button type="primary" icon={<ImportOutlined />}>
                {t("mySkills.importFromMarket")}
              </Button>
              <span className={styles.marketImportHint}>
                {t("mySkills.marketImportHint")}
              </span>
            </div>
          </div>
        )}

        {/* Install Modal */}
        <Modal
          open={installOpen}
          title={t("mySkills.installTitle")}
          onCancel={() => setInstallOpen(false)}
          onOk={handleInstall}
          okButtonProps={{ loading: submitting }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 8 }}>
            <div>
              <div style={{ marginBottom: 4 }}>{t("mySkills.skill")}</div>
              <Select
                style={{ width: "100%" }}
                placeholder={t("mySkills.selectSkill")}
                value={form.skillId}
                onChange={(v) => setForm((f) => ({ ...f, skillId: v }))}
                options={skillOptions.map((s) => ({
                  value: s.id,
                  label: s.displayName ? `${s.displayName} (${s.name})` : s.name,
                }))}
              />
            </div>
            <div>
              <div style={{ marginBottom: 4 }}>{t("mySkills.provenance")}</div>
              <Select
                style={{ width: "100%" }}
                value={form.provenance}
                onChange={(v: "enterprise" | "personal") =>
                  setForm((f) => ({ ...f, provenance: v }))
                }
                options={[
                  { value: "personal", label: t("mySkills.personal") },
                  { value: "enterprise", label: t("mySkills.enterprise") },
                ]}
              />
            </div>
          </div>
        </Modal>

        {/* Upload Skill Modal */}
        <UploadSkillModal
          open={uploadModalOpen}
          uploading={uploading}
          setUploading={setUploading}
          onCancel={() => setUploadModalOpen(false)}
          onSuccess={refresh}
        />
      </div>
    </Spin>
  );
}