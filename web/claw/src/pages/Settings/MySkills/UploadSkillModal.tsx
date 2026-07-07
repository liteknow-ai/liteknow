import { useState, useRef, useCallback } from "react";
import { Modal, Button, message } from "antd";
import { InboxOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { skillApi } from "@/api/modules/skill";
import styles from "./UploadSkillModal.module.less";

interface UploadSkillModalProps {
  open: boolean;
  uploading: boolean;
  setUploading: (v: boolean) => void;
  onCancel: () => void;
  onSuccess: () => void;
}

export function UploadSkillModal({
  open,
  uploading,
  setUploading,
  onCancel,
  onSuccess,
}: UploadSkillModalProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const handleFile = useCallback((file: File) => {
    if (!file.name.toLowerCase().endsWith(".zip")) {
      message.warning(t("skills.zipOnly"));
      return;
    }
    setSelectedFile(file);
  }, [t]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOver(false);
  }, []);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [handleFile],
  );

  const handleConfirm = async () => {
    if (!selectedFile || uploading) return;
    setUploading(true);
    try {
      const result = await skillApi.uploadSkill(selectedFile);
      if (result.imported.length > 0) {
        message.success(t("skills.uploadSuccess"));
        setSelectedFile(null);
        onSuccess();
      } else if (result.count === 0) {
        message.info(t("skills.uploadNoChange"));
        setSelectedFile(null);
      }
    } catch (e: any) {
      message.error(e?.message || t("skills.uploadFailed"));
    } finally {
      setUploading(false);
    }
  };

  const handleCancel = () => {
    if (uploading) return;
    setSelectedFile(null);
    onCancel();
  };

  const handleClear = () => {
    setSelectedFile(null);
  };

  return (
    <Modal
      className={styles.uploadModal}
      title={t("skills.uploadSkill")}
      open={open}
      onCancel={handleCancel}
      keyboard={!uploading}
      closable={!uploading}
      maskClosable={!uploading}
      width={520}
      footer={
        <div className={styles.modalFooter}>
          <Button className={styles.cancelBtn} onClick={handleCancel}>
            {t("common.cancel")}
          </Button>
          <Button
            type="primary"
            className={styles.confirmBtn}
            onClick={handleConfirm}
            loading={uploading}
            disabled={!selectedFile}
          >
            {t("common.confirm")}
          </Button>
        </div>
      }
    >
      <input
        type="file"
        accept=".zip"
        ref={fileInputRef}
        onChange={handleInputChange}
        style={{ display: "none" }}
      />

      <div
        className={`${styles.dropZone} ${dragOver ? styles.dragOver : ""} ${selectedFile ? styles.hasFile : ""}`}
        onClick={() => fileInputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        <div className={styles.dropZoneIcon}>
          <InboxOutlined />
        </div>
        <div className={styles.dropZoneText}>
          {selectedFile ? (
            <>
              <span className={styles.fileName}>{selectedFile.name}</span>
              <button
                className={styles.clearBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  handleClear();
                }}
                type="button"
              >
                {t("common.clear")}
              </button>
            </>
          ) : (
            <span className={styles.dropHint}>
              {t("skills.dragDropOrClick")}
            </span>
          )}
        </div>
      </div>

      <div className={styles.hints}>
        <p className={styles.hintLine}>
          {t("skills.uploadFormatHint")}
        </p>
        <p className={styles.hintLine}>
          {t("skills.uploadSkillMdHint")}
        </p>
      </div>
    </Modal>
  );
}