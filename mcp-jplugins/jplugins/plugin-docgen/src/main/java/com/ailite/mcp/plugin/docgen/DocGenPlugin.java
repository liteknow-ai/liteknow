package com.ailite.mcp.plugin.docgen;

import com.ailite.mcp.plugin.api.ConfigFieldDef;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.poi.xwpf.usermodel.*;
import org.commonmark.ext.gfm.tables.*;
import org.commonmark.node.*;
import org.commonmark.parser.Parser;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

public class DocGenPlugin implements McpPlugin {

    private Map<String, String> config = Map.of();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private static final List<String> MONO_FONTS = List.of("Courier New", "Consolas", " monospace");

    @Override
    public void init(Map<String, String> cfg) {
        this.config = new HashMap<>(cfg);
    }

    @Override
    public List<ConfigFieldDef> getConfigSchema() {
        return List.of(
            new ConfigFieldDef("backend_base_url", "后端 API 地址", "string", false, "http://localhost:8080", "LiteKnow API 后端基础地址（用于上传生成的文档）", null)
        );
    }

    @Tool(description = "将 Markdown 内容转换为 Word 文档（.docx），自动上传至存储服务并返回下载链接")
    public Result doc_generate_word(
            @ToolParam(description = "Markdown 格式的文档内容") String markdownContent,
            @ToolParam(description = "输出文件名（不含扩展名），不指定则自动生成") @Nullable String outputName)
            throws Exception {

        if (markdownContent == null || markdownContent.isBlank()) {
            return Result.error("Markdown 内容不能为空");
        }

        String fileName = (outputName != null && !outputName.isBlank())
                ? outputName : "document_" + System.currentTimeMillis();

        Path tempFile = Files.createTempFile("docgen-", ".docx");
        try {
            // 转换 MD → DOCX
            try (XWPFDocument doc = new XWPFDocument()) {
                Parser parser = Parser.builder()
                        .extensions(List.of(TablesExtension.create()))
                        .build();
                Node node = parser.parse(markdownContent);
                new DocxVisitor(doc).visit(node);

                try (OutputStream out = Files.newOutputStream(tempFile)) {
                    doc.write(out);
                }
            }

            long fileSize = Files.size(tempFile);

            // 上传到后端存储
            String downloadUrl = uploadToBackend(tempFile, fileName + ".docx");

            return Result.ok(Map.of(
                    "url", downloadUrl,
                    "fileName", fileName + ".docx",
                    "size", fileSize
            ));
        } finally {
            try { Files.deleteIfExists(tempFile); } catch (Exception ignored) {}
        }
    }

    @Tool(description = "生成 Excel 报表（.xlsx）")
    public Result doc_generate_excel(
            @ToolParam(description = "工作表定义列表，每个元素包含 sheetName 和 rows 字段") List<Map<String, Object>> sheets) {
        return Result.error("not implemented");
    }

    // ---- HTTP 上传 ----

    private String uploadToBackend(Path filePath, String fileName) throws Exception {
        String baseUrl = config.getOrDefault("backend_base_url", "http://localhost:8080");
        String token = config.getOrDefault("backend_internal_token", "");

        String boundary = "----" + UUID.randomUUID();
        byte[] fileBytes = Files.readAllBytes(filePath);

        String header = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"file\"; filename=\"" + fileName + "\"\r\n"
                + "Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n";
        String footer = "\r\n--" + boundary + "--\r\n";

        var bodyPublisher = HttpRequest.BodyPublishers.ofByteArrays(List.of(
                header.getBytes(), fileBytes, footer.getBytes()));

        var requestBuilder = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/mcp/market/docgen/upload"))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary);
        if (token != null && !token.isBlank()) {
            requestBuilder.header("Authorization", "Bearer " + token);
        }

        HttpResponse<String> response = HttpClient.newHttpClient()
                .send(requestBuilder.POST(bodyPublisher).build(),
                        HttpResponse.BodyHandlers.ofString());

        if (response.statusCode() != 200) {
            throw new RuntimeException("上传失败: HTTP " + response.statusCode() + " " + response.body());
        }

        Map<String, Object> resultMap = objectMapper.readValue(
                response.body(), new TypeReference<Map<String, Object>>() {});
        int code = ((Number) resultMap.getOrDefault("code", 500)).intValue();
        if (code != 200) {
            throw new RuntimeException("上传失败: " + resultMap.getOrDefault("msg", "未知错误"));
        }
        return (String) resultMap.get("data");
    }

    // ---- Markdown → DOCX 渲染器 ----

    private static class DocxVisitor {
        private final XWPFDocument doc;

        DocxVisitor(XWPFDocument doc) {
            this.doc = doc;
        }

        void visit(Node node) {
            visitChildren(node);
        }

        private void visitChildren(Node parent) {
            Node child = parent.getFirstChild();
            while (child != null) {
                dispatch(child);
                child = child.getNext();
            }
        }

        private void dispatch(Node node) {
            if (node instanceof Heading) {
                renderHeading((Heading) node);
            } else if (node instanceof Paragraph) {
                renderParagraph(node);
            } else if (node instanceof FencedCodeBlock) {
                renderFencedCode((FencedCodeBlock) node);
            } else if (node instanceof IndentedCodeBlock) {
                renderIndentedCode((IndentedCodeBlock) node);
            } else if (node instanceof BulletList) {
                renderBulletList((BulletList) node);
            } else if (node instanceof OrderedList) {
                renderOrderedList((OrderedList) node);
            } else if (node instanceof ThematicBreak) {
                renderThematicBreak();
            } else if (node instanceof TableBlock) {
                renderTable((TableBlock) node);
            } else if (node instanceof BlockQuote) {
                renderBlockQuote(node);
            } else if (node instanceof ListItem) {
                // ListItem 由 renderBulletList/renderOrderedList 处理
            } else {
                visitChildren(node);
            }
        }

        // ---- 块级渲染 ----

        private void renderHeading(Heading heading) {
            XWPFParagraph p = doc.createParagraph();
            p.setStyle("Heading" + Math.min(heading.getLevel(), 9));
            XWPFRun r = p.createRun();
            r.setBold(true);
            int[] sizes = {22, 18, 16, 14, 12, 12};
            r.setFontSize(sizes[Math.min(heading.getLevel() - 1, 5)]);
            StringBuilder text = new StringBuilder();
            extractText(heading, text);
            r.setText(text.toString());
        }

        private void renderParagraph(Node para) {
            XWPFParagraph p = doc.createParagraph();
            p.setSpacingAfter(120);
            renderInlines(para, p);
        }

        private void renderFencedCode(FencedCodeBlock block) {
            XWPFParagraph p = doc.createParagraph();
            p.setSpacingBefore(80);
            p.setSpacingAfter(80);
            p.setBorderTop(Borders.SINGLE);
            p.setBorderBottom(Borders.SINGLE);
            p.setBorderLeft(Borders.SINGLE);
            p.setBorderRight(Borders.SINGLE);
            XWPFRun r = p.createRun();
            r.setFontFamily(MONO_FONTS.get(0));
            r.setFontSize(9);
            r.setText(block.getLiteral());
        }

        private void renderIndentedCode(IndentedCodeBlock block) {
            XWPFParagraph p = doc.createParagraph();
            p.setIndentationLeft(480);
            XWPFRun r = p.createRun();
            r.setFontFamily(MONO_FONTS.get(0));
            r.setFontSize(9);
            r.setText(block.getLiteral());
        }

        private void renderBulletList(BulletList list) {
            int index = 0;
            Node child = list.getFirstChild();
            while (child != null) {
                if (child instanceof ListItem) {
                    XWPFParagraph p = doc.createParagraph();
                    p.setIndentationLeft(720);
                    p.setIndentationFirstLine(-360);
                    p.setSpacingAfter(40);
                    XWPFRun r = p.createRun();
                    r.setText(list.isTight() ? "•  " : "•  ");
                    renderInlines(child, p);
                }
                child = child.getNext();
                index++;
            }
        }

        private void renderOrderedList(OrderedList list) {
            int counter = list.getStartNumber();
            Node child = list.getFirstChild();
            while (child != null) {
                if (child instanceof ListItem) {
                    XWPFParagraph p = doc.createParagraph();
                    p.setIndentationLeft(720);
                    p.setIndentationFirstLine(-360);
                    p.setSpacingAfter(40);
                    XWPFRun r = p.createRun();
                    r.setText(counter + ".  ");
                    renderInlines(child, p);
                    counter++;
                }
                child = child.getNext();
            }
        }

        private void renderThematicBreak() {
            XWPFParagraph p = doc.createParagraph();
            p.setBorderBottom(Borders.SINGLE);
            p.setSpacingAfter(120);
        }

        @SuppressWarnings("unchecked")
        private void renderTable(TableBlock table) {
            // 收集行数据
            List<List<String>> rows = new ArrayList<>();
            int colCount = 0;

            Node body = table.getFirstChild(); // TableHead 或 TableBody
            while (body != null) {
                if (body instanceof TableHead || body instanceof TableBody) {
                    Node rowNode = body.getFirstChild();
                    while (rowNode != null) {
                        if (rowNode instanceof TableRow) {
                            List<String> cells = new ArrayList<>();
                            Node cellNode = rowNode.getFirstChild();
                            while (cellNode != null) {
                                if (cellNode instanceof TableCell) {
                                    StringBuilder cellText = new StringBuilder();
                                    extractText(cellNode, cellText);
                                    cells.add(cellText.toString().strip());
                                }
                                cellNode = cellNode.getNext();
                            }
                            colCount = Math.max(colCount, cells.size());
                            rows.add(cells);
                        }
                        rowNode = rowNode.getNext();
                    }
                }
                body = body.getNext();
            }

            if (rows.isEmpty()) return;

            XWPFTable t = doc.createTable(rows.size(), colCount);
            t.setWidth("100%");

            for (int ri = 0; ri < rows.size(); ri++) {
                XWPFTableRow row = t.getRow(ri);
                List<String> cells = rows.get(ri);
                boolean isHeader = ri == 0;
                for (int ci = 0; ci < colCount; ci++) {
                    XWPFTableCell cell = row.getCell(ci);
                    String text = ci < cells.size() ? cells.get(ci) : "";
                    XWPFParagraph cp = cell.getParagraphs().get(0);
                    if (cp != null) {
                        XWPFRun cr = cp.createRun();
                        cr.setFontSize(9);
                        cr.setText(text);
                        if (isHeader) {
                            cr.setBold(true);
                            cr.setColor("FFFFFF");
                        }
                    }
                    if (isHeader) {
                        cell.setColor("4472C4");
                    } else if (ri % 2 == 0) {
                        cell.setColor("D9E2F3");
                    }
                }
            }
        }

        private void renderBlockQuote(Node quote) {
            XWPFParagraph p = doc.createParagraph();
            p.setIndentationLeft(480);
            p.setSpacingAfter(80);
            StringBuilder text = new StringBuilder();
            extractText(quote, text);
            XWPFRun r = p.createRun();
            r.setItalic(true);
            r.setColor("666666");
            r.setText(text.toString().strip());
        }

        // ---- 内联渲染 ----

        private void renderInlines(Node parent, XWPFParagraph p) {
            Node child = parent.getFirstChild();
            while (child != null) {
                renderInline(child, p);
                child = child.getNext();
            }
        }

        private void renderInline(Node node, XWPFParagraph p) {
            if (node instanceof Text) {
                XWPFRun r = p.createRun();
                r.setText(((Text) node).getLiteral());
            } else if (node instanceof Code) {
                XWPFRun r = p.createRun();
                r.setFontFamily(MONO_FONTS.get(0));
                r.setFontSize(9);
                r.setText(((Code) node).getLiteral());
            } else if (node instanceof Emphasis) {
                XWPFRun r = p.createRun();
                r.setItalic(true);
                StringBuilder text = new StringBuilder();
                extractText(node, text);
                r.setText(text.toString());
            } else if (node instanceof StrongEmphasis) {
                XWPFRun r = p.createRun();
                r.setBold(true);
                StringBuilder text = new StringBuilder();
                extractText(node, text);
                r.setText(text.toString());
            } else if (node instanceof SoftLineBreak || node instanceof HardLineBreak) {
                p.createRun().addBreak();
            } else if (node instanceof Link) {
                // 渲染链接文本
                XWPFRun r = p.createRun();
                StringBuilder text = new StringBuilder();
                extractText(node, text);
                r.setText(text.toString());
                // docx 超链接创建较复杂，省略
            } else {
                // 其他内联节点，递归
                visitChildren(node);
            }
        }

        private void extractText(Node parent, StringBuilder sb) {
            Node child = parent.getFirstChild();
            while (child != null) {
                if (child instanceof Text) {
                    sb.append(((Text) child).getLiteral());
                } else if (child instanceof Code) {
                    sb.append(((Code) child).getLiteral());
                } else if (child instanceof SoftLineBreak || child instanceof HardLineBreak) {
                    sb.append('\n');
                } else {
                    extractText(child, sb);
                }
                child = child.getNext();
            }
        }
    }
}
