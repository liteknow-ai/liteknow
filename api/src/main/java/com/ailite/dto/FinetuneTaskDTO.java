package com.ailite.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;

@Data
public class FinetuneTaskDTO {

    private String name;

    @NotNull(message = "数据集ID不能为空")
    private Long datasetId;

    @NotBlank(message = "基础模型不能为空")
    private String baseModel;

    private String outputName;

    private String method; // lora, qlora_4bit, qlora_8bit

    private BigDecimal learningRate;

    private Integer epochs;

    private Integer batchSize;

    private Integer gradientAccumulationSteps;

    private Integer loraRank;

    private Integer loraAlpha;

    private Integer maxSeqLength;

    private Boolean gradientCheckpointing;
}
