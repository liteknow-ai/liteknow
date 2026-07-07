package com.ailite.harness.skill.script;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

/**
 * 外部脚本执行器。
 * <p>
 * 通过 ProcessBuilder 执行 python/node/shell 脚本，
 * 将 ScriptInput 序列化为 JSON 写入 stdin，从 stdout 读取结果。
 * 适用于 Skill 中需要调用外部脚本的场景（如自定义数据转换）。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillScriptRunner {

    private final ObjectMapper objectMapper;

    /**
     * 执行脚本并返回结果
     *
     * @param interpreter 解释器路径（python3/node/bash 等）
     * @param scriptPath  脚本文件路径
     * @param input       输入参数
     * @param timeoutSec  超时秒数
     * @return 脚本 stdout 输出
     */
    public String execute(String interpreter, String scriptPath, ScriptInput input, int timeoutSec) {
        try {
            ProcessBuilder pb = new ProcessBuilder(interpreter, scriptPath);
            pb.redirectErrorStream(false);

            Process process = pb.start();

            // 写入 stdin
            try (OutputStreamWriter writer = new OutputStreamWriter(
                    process.getOutputStream(), StandardCharsets.UTF_8)) {
                writer.write(objectMapper.writeValueAsString(input));
                writer.flush();
            }

            // 读取 stdout
            StringBuilder output = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    output.append(line).append("\n");
                }
            }

            // 读取 stderr
            StringBuilder error = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(process.getErrorStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    error.append(line).append("\n");
                }
            }

            boolean finished = process.waitFor(timeoutSec, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                throw new RuntimeException("脚本执行超时 (" + timeoutSec + "s): " + scriptPath);
            }

            int exitCode = process.exitValue();
            if (exitCode != 0) {
                log.warn("脚本退出码非零: exitCode={}, stderr={}", exitCode, error);
                throw new RuntimeException("脚本执行失败, exitCode=" + exitCode + ": " + error);
            }

            return output.toString().trim();

        } catch (Exception e) {
            throw new RuntimeException("脚本执行异常: " + e.getMessage(), e);
        }
    }
}
