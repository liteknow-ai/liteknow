package com.ailite.model.vo;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class BackupRecordVO {

    private String id;
    private String name;
    private String type;  // manual / automatic
    private long size;
    private String sizeFormatted;
    private LocalDateTime createdAt;
    private String status;  // success / failed / in_progress
    private String description;
    private String path;
}