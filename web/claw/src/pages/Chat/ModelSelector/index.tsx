import { useState, useEffect, useRef, useMemo } from "react";
import { Dropdown, Spin } from "antd";
import {
  CheckOutlined,
  SearchOutlined,
  CloseCircleFilled,
  DownOutlined,
  UpOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { fetchEnabledModels } from "../../../api/modules/models";
import type { LiteKnowModel } from "../../../api/modules/models";
import styles from "./index.module.less";

function groupByProvider(models: LiteKnowModel[]): Map<string, LiteKnowModel[]> {
  const groups = new Map<string, LiteKnowModel[]>();
  for (const m of models) {
    const key = m.provider || "unknown";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(m);
  }
  return groups;
}

interface ModelSelectorProps {
  selectedModelConfigId: string | null;
  onSelect: (id: string | null) => void;
}

export default function ModelSelector({
  selectedModelConfigId,
  onSelect,
}: ModelSelectorProps) {
  const { t } = useTranslation();
  const [models, setModels] = useState<LiteKnowModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchEnabledModels()
      .then((data) => {
        if (!cancelled) setModels(data);
      })
      .catch((err) => console.error("ModelSelector: failed to load models", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // Auto-select the default model when no model is selected yet
  useEffect(() => {
    if (!selectedModelConfigId && models.length > 0) {
      const defaultModel = models.find((m) => m.isDefault) || models[0];
      if (defaultModel) {
        onSelect(defaultModel.id);
      }
    }
  }, [models, selectedModelConfigId, onSelect]);

  const grouped = useMemo(() => groupByProvider(models), [models]);

  const filteredGroups = useMemo(() => {
    if (!searchQuery.trim()) return grouped;
    const q = searchQuery.toLowerCase();
    const result = new Map<string, LiteKnowModel[]>();
    for (const [provider, list] of grouped) {
      const filtered = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.modelName.toLowerCase().includes(q) ||
          provider.toLowerCase().includes(q),
      );
      if (filtered.length > 0) result.set(provider, filtered);
    }
    return result;
  }, [grouped, searchQuery]);

  // Focus search input when dropdown opens; clear query when closes
  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    } else {
      setSearchQuery("");
    }
  }, [open]);

  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedModelConfigId) ?? null,
    [models, selectedModelConfigId],
  );

  // Display label
  const triggerLabel = selectedModel
    ? selectedModel.name
    : t("modelSelector.selectModel") || "选择模型";

  const handleSelect = (modelId: string) => {
    setOpen(false);
    onSelect(
      modelId === selectedModelConfigId ? null : modelId,
    );
  };

  const renderModelList = () => {
    if (loading) {
      return (
        <div className={styles.spinWrapper}>
          <Spin size="small" />
        </div>
      );
    }

    if (filteredGroups.size === 0) {
      return (
        <div className={styles.emptyTip}>
          {searchQuery.trim()
            ? t("modelSelector.noModelsFound") || "未找到匹配的模型"
            : "暂无可用模型，请先在后台配置并启用模型"}
        </div>
      );
    }

    return (
      <>
        {Array.from(filteredGroups.entries()).map(([provider, providerModels]) => (
          <div key={provider} className={styles.providerGroup}>
            <div className={styles.providerHeader}>
              <span className={styles.providerHeaderName}>{provider}</span>
            </div>
            {providerModels.map((model) => {
              const isActive = model.id === selectedModelConfigId;
              return (
                <div
                  key={model.id}
                  className={[
                    styles.modelItem,
                    isActive ? styles.modelItemActive : "",
                  ].join(" ")}
                  onClick={() => handleSelect(model.id)}
                >
                  <span className={styles.modelName}>{model.name}</span>
                  <div className={styles.modelTags}>
                    {model.isDefault && (
                      <span className={styles.defaultTag}>默认</span>
                    )}
                    {isActive && <CheckOutlined className={styles.checkIcon} />}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </>
    );
  };

  const dropdownContent = (
    <div className={styles.panel}>
      <div className={styles.searchWrapper}>
        <SearchOutlined className={styles.searchIcon} />
        <input
          ref={searchInputRef}
          className={styles.searchInput}
          placeholder={t("modelSelector.searchModels") || "搜索模型"}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <CloseCircleFilled
            className={styles.searchClear}
            onClick={(e) => {
              e.stopPropagation();
              setSearchQuery("");
              searchInputRef.current?.focus();
            }}
          />
        )}
      </div>
      <div className={styles.listContainer}>{renderModelList()}</div>
    </div>
  );

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      popupRender={() => (
        <div style={{ transform: "translateY(0)" }}>{dropdownContent}</div>
      )}
      trigger={["click"]}
      placement="bottomLeft"
    >
      <div
        className={[styles.trigger, open ? styles.triggerActive : ""].join(" ")}
      >
        <span className={styles.triggerName}>{triggerLabel}</span>
        {open ? <UpOutlined /> : <DownOutlined />}
      </div>
    </Dropdown>
  );
}
