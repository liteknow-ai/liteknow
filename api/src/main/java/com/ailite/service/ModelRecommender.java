package com.ailite.service;

import com.ailite.model.entity.ModelDownloadRegistry;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * 模型推荐引擎 - 基于硬件信息推荐最适合的本地 LLM 模型
 *
 * 算法从 Python model_recommender.py 移植，保持一致的匹配逻辑。
 * 输入：模型注册表列表 + 硬件信息（来自 AI Service 硬件检测）
 * 输出：按匹配度排序的推荐列表
 */
@Component
public class ModelRecommender {

    public static final String MATCH_PERFECT = "perfect";
    public static final String MATCH_SUITABLE = "suitable";
    public static final String MATCH_LOW_MEM = "low_mem";
    public static final String MATCH_INCOMPATIBLE = "incompatible";

    /**
     * 基于硬件信息推荐模型，按匹配度降序
     *
     * @param models   模型注册表列表
     * @param hardware 硬件信息 Map（来自 AI Service `/api/model/hardware` 的 data 字段）
     * @return 按匹配度排序的推荐列表
     */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> recommend(List<ModelDownloadRegistry> models, Map<String, Object> hardware) {
        List<Map<String, Object>> results = new ArrayList<>();

        for (ModelDownloadRegistry entry : models) {
            String match = evaluateCompatibility(entry, hardware);
            double score = calcMatchScore(entry, match, hardware);

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("model_id", entry.getModelId());
            result.put("name", entry.getModelName());
            result.put("engine", entry.getEngine());
            result.put("pull_name", entry.getPullName());
            result.put("disk_size_gb", entry.getDiskSizeGb());
            result.put("ram_required_gb", entry.getRamRequiredGb());
            result.put("vram_required_gb", entry.getVramRequiredGb());
            result.put("supports_cpu", entry.getSupportsCpu());
            result.put("description", entry.getDescription() != null ? entry.getDescription() : "");
            result.put("recommended_for", parseTags(entry.getRecommendedFor()));
            result.put("requires_os", entry.getRequiresOs());
            result.put("requires_arch", entry.getRequiresArch());
            result.put("requires_gpu", entry.getRequiresGpu());
            result.put("match", match);
            result.put("score", score);
            results.add(result);
        }

        // 排序: perfect → suitable → low_mem → incompatible, 同级按 score 降序
        Map<String, Integer> order = Map.of(
                MATCH_PERFECT, 0, MATCH_SUITABLE, 1, MATCH_LOW_MEM, 2, MATCH_INCOMPATIBLE, 3
        );
        results.sort((a, b) -> {
            int cmp = order.getOrDefault(a.get("match"), 9) - order.getOrDefault(b.get("match"), 9);
            if (cmp != 0) return cmp;
            return Double.compare((double) b.get("score"), (double) a.get("score"));
        });

        return results;
    }

    /**
     * 判断模型与硬件的匹配等级
     */
    String evaluateCompatibility(ModelDownloadRegistry entry, Map<String, Object> hw) {
        String osType = str(hw.get("os_type"));
        String arch = str(hw.get("arch"));
        double diskFreeGb = doubleVal(hw.get("disk_free_gb"));
        double totalRamGb = doubleVal(hw.get("total_ram_gb"));

        // 1. 平台兼容性
        if (entry.getRequiresOs() != null && !entry.getRequiresOs().equals(osType)) {
            return MATCH_INCOMPATIBLE;
        }
        if (entry.getRequiresArch() != null && !entry.getRequiresArch().equals(arch)) {
            return MATCH_INCOMPATIBLE;
        }
        if (Boolean.TRUE.equals(entry.getRequiresGpu()) && !hasGpu(hw)) {
            return MATCH_INCOMPATIBLE;
        }

        // 2. vLLM 需要 NVIDIA GPU
        if ("vllm".equals(entry.getEngine()) && !boolVal(hw.get("has_nvidia_gpu"))) {
            return MATCH_INCOMPATIBLE;
        }

        // 3. 磁盘空间检查
        if (diskFreeGb > 0 && entry.getDiskSizeGb() != null && diskFreeGb < entry.getDiskSizeGb() * 1.5) {
            return MATCH_LOW_MEM;
        }

        // 4. 显存检查 (GPU 模型)
        double availableVram = bestGpuVramGb(hw);
        if (!Boolean.TRUE.equals(entry.getSupportsCpu()) && availableVram > 0) {
            double vramRequired = doubleVal(entry.getVramRequiredGb());
            if (availableVram < vramRequired * 0.8) {
                return MATCH_LOW_MEM;
            }
            if (availableVram < vramRequired) {
                return MATCH_SUITABLE;
            }
        }

        // 5. 内存检查
        if (totalRamGb > 0 && entry.getRamRequiredGb() != null && totalRamGb < entry.getRamRequiredGb() * 0.8) {
            return MATCH_LOW_MEM;
        }
        if (totalRamGb > 0 && entry.getRamRequiredGb() != null && totalRamGb < entry.getRamRequiredGb()) {
            return MATCH_SUITABLE;
        }

        // CPU only 模型，且有 GPU 时降一级
        if (Boolean.TRUE.equals(entry.getSupportsCpu())
                && !Boolean.TRUE.equals(entry.getRequiresGpu())
                && hasGpu(hw)) {
            return MATCH_SUITABLE;
        }

        return MATCH_PERFECT;
    }

    /**
     * 计算匹配得分 (0-100)，用于同等级内排序
     */
    double calcMatchScore(ModelDownloadRegistry entry, String match, Map<String, Object> hw) {
        if (MATCH_INCOMPATIBLE.equals(match)) return 0;

        double score = 50.0;

        // VRAM 充裕度加分
        double availableVram = bestGpuVramGb(hw);
        double vramRequired = doubleVal(entry.getVramRequiredGb());
        if (availableVram > 0 && vramRequired > 0) {
            double ratio = availableVram / vramRequired;
            if (ratio >= 1.5) score += 20;
            else if (ratio >= 1.0) score += 10;
            else if (ratio >= 0.8) score += 5;
        }

        // RAM 充裕度加分
        double totalRamGb = doubleVal(hw.get("total_ram_gb"));
        double ramRequired = doubleVal(entry.getRamRequiredGb());
        if (totalRamGb > 0 && ramRequired > 0) {
            double ratio = totalRamGb / ramRequired;
            if (ratio >= 2.0) score += 15;
            else if (ratio >= 1.5) score += 8;
        }

        // 磁盘充裕度
        double diskFreeGb = doubleVal(hw.get("disk_free_gb"));
        double diskSizeGb = doubleVal(entry.getDiskSizeGb());
        if (diskFreeGb > 0 && diskSizeGb > 0) {
            double ratio = diskFreeGb / diskSizeGb;
            if (ratio >= 5) score += 10;
            else if (ratio >= 3) score += 5;
        }

        // 模型大小加分
        score += Math.min(diskSizeGb, 20) * 0.5;

        return Math.round(score * 10.0) / 10.0;
    }

    // ============ 辅助方法 ============

    private boolean hasGpu(Map<String, Object> hw) {
        return boolVal(hw.get("has_nvidia_gpu"))
                || boolVal(hw.get("has_apple_silicon"))
                || boolVal(hw.get("has_amd_gpu"));
    }

    @SuppressWarnings("unchecked")
    private double bestGpuVramGb(Map<String, Object> hw) {
        List<Map<String, Object>> gpus = (List<Map<String, Object>>) hw.get("gpus");
        if (gpus == null || gpus.isEmpty()) return 0;
        return gpus.stream()
                .mapToDouble(g -> doubleVal(g.get("vram_total_gb")))
                .max()
                .orElse(0);
    }

    private List<String> parseTags(String tags) {
        if (tags == null || tags.isBlank()) return List.of();
        return Arrays.stream(tags.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    private String str(Object v) {
        return v != null ? v.toString() : "";
    }

    private boolean boolVal(Object v) {
        if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof Number) return ((Number) v).intValue() != 0;
        return false;
    }

    private double doubleVal(Object v) {
        if (v instanceof Number) return ((Number) v).doubleValue();
        return 0.0;
    }
}
