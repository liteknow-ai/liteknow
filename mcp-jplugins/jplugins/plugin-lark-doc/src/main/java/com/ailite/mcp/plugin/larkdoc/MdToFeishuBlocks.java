package com.ailite.mcp.plugin.larkdoc;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.commonmark.ext.gfm.tables.*;
import org.commonmark.node.*;

import java.util.*;

/**
 * 将 Markdown 文本转换为飞书 Block 列表（JSON Array）。
 * <p>
 * 支持的块类型：heading1-9、text、bullet、ordered、code、quote、divider、table。
 * 内联元素：bold、italic、inline code、link。
 */
class MdToFeishuBlocks {

    private static final ObjectMapper mapper = new ObjectMapper();
    private static final org.commonmark.parser.Parser PARSER =
            org.commonmark.parser.Parser.builder()
                    .extensions(List.of(TablesExtension.create()))
                    .build();

    // ---- Block type constants ----
    private static final int BLOCK_HEADING1 = 1;
    private static final int BLOCK_HEADING2 = 2;
    private static final int BLOCK_HEADING3 = 3;
    private static final int BLOCK_HEADING4 = 4;
    private static final int BLOCK_HEADING5 = 5;
    private static final int BLOCK_HEADING6 = 6;
    private static final int BLOCK_HEADING7 = 7;
    private static final int BLOCK_HEADING8 = 8;
    private static final int BLOCK_HEADING9 = 9;
    private static final int BLOCK_TEXT = 10;
    private static final int BLOCK_BULLET = 11;
    private static final int BLOCK_ORDERED = 12;
    private static final int BLOCK_CODE = 13;
    private static final int BLOCK_QUOTE = 14;
    private static final int BLOCK_DIVIDER = 16;
    private static final int BLOCK_TABLE = 17;
    private static final int BLOCK_TABLE_CELL = 18;
    // block_type 31 = grid (table row wrapper in newer API versions)
    // block_type 32 = grid_column

    private static final int TABLE_CELL_TEXT = 10;

    /** 将 Markdown 字符串解析为飞书 blocks JSON Array */
    static ArrayNode convert(String markdown) {
        Node doc = PARSER.parse(markdown);
        ArrayNode blocks = mapper.createArrayNode();
        processChildren(doc, blocks);
        return blocks;
    }

    // ---- Block dispatch ----

    private static void processChildren(Node parent, ArrayNode target) {
        Node child = parent.getFirstChild();
        while (child != null) {
            dispatchBlock(child, target);
            child = child.getNext();
        }
    }

    private static void dispatchBlock(Node node, ArrayNode target) {
        if (node instanceof Heading h) {
            target.add(headingBlock(h));
        } else if (node instanceof Paragraph p) {
            target.add(textBlock(p));
        } else if (node instanceof FencedCodeBlock c) {
            target.add(codeBlock(c.getInfo(), c.getLiteral()));
        } else if (node instanceof IndentedCodeBlock c) {
            target.add(codeBlock("", c.getLiteral()));
        } else if (node instanceof BulletList list) {
            Node child = list.getFirstChild();
            while (child != null) {
                if (child instanceof ListItem li) {
                    target.add(listItemBlock(BLOCK_BULLET, li, false));
                }
                child = child.getNext();
            }
        } else if (node instanceof OrderedList list) {
            Node child = list.getFirstChild();
            while (child != null) {
                if (child instanceof ListItem li) {
                    target.add(listItemBlock(BLOCK_ORDERED, li, true));
                }
                child = child.getNext();
            }
        } else if (node instanceof BlockQuote q) {
            target.add(quoteBlock(q));
        } else if (node instanceof ThematicBreak) {
            target.add(dividerBlock());
        } else if (node instanceof TableBlock t) {
            addTableBlocks(t, target);
        } else {
            // 未知块类型，遍历子节点
            processChildren(node, target);
        }
    }

    // ---- Heading ----

    private static ObjectNode headingBlock(Heading h) {
        int level = Math.min(h.getLevel(), 9);
        int blockType = BLOCK_HEADING1 + (level - 1);
        String typeKey = "heading" + level;
        ObjectNode block = mapper.createObjectNode();
        block.put("block_type", blockType);
        ObjectNode heading = mapper.createObjectNode();
        heading.set("elements", buildInlineElements(h));
        block.set(typeKey, heading);
        return block;
    }

    // ---- Text ----

    private static ObjectNode textBlock(Paragraph p) {
        ObjectNode block = mapper.createObjectNode();
        block.put("block_type", BLOCK_TEXT);
        ObjectNode text = mapper.createObjectNode();
        text.set("elements", buildInlineElements(p));
        block.set("text", text);
        return block;
    }

    // ---- Code ----

    private static ObjectNode codeBlock(String info, String literal) {
        ObjectNode block = mapper.createObjectNode();
        block.put("block_type", BLOCK_CODE);
        ObjectNode code = mapper.createObjectNode();
        // elements: single text_run with the whole literal
        ArrayNode elements = mapper.createArrayNode();
        ObjectNode run = mapper.createObjectNode();
        ObjectNode textRun = mapper.createObjectNode();
        textRun.put("content", literal);
        textRun.set("text_element_style", mapper.createObjectNode());
        run.set("text_run", textRun);
        elements.add(run);
        code.set("elements", elements);
        // style: language
        ObjectNode style = mapper.createObjectNode();
        style.put("language", mapLanguage(info));
        code.set("style", style);
        block.set("code", code);
        return block;
    }

    // ---- List ----

    private static ObjectNode listItemBlock(int blockType, ListItem li, boolean ordered) {
        ObjectNode block = mapper.createObjectNode();
        block.put("block_type", blockType);
        String key = ordered ? "ordered" : "bullet";
        ObjectNode content = mapper.createObjectNode();
        content.set("elements", buildInlineElements(li));
        block.set(key, content);
        return block;
    }

    // ---- Quote ----

    private static ObjectNode quoteBlock(BlockQuote q) {
        ObjectNode block = mapper.createObjectNode();
        block.put("block_type", BLOCK_QUOTE);
        ObjectNode quote = mapper.createObjectNode();
        quote.set("elements", buildInlineElements(q));
        block.set("quote", quote);
        return block;
    }

    // ---- Divider ----

    private static ObjectNode dividerBlock() {
        ObjectNode block = mapper.createObjectNode();
        block.put("block_type", BLOCK_DIVIDER);
        block.set("divider", mapper.createObjectNode());
        return block;
    }

    // ---- Table ----

    private static void addTableBlocks(TableBlock table, ArrayNode target) {
        // 收集行数据
        List<List<String>> rows = new ArrayList<>();
        List<Boolean> headers = new ArrayList<>();

        Node body = table.getFirstChild();
        while (body != null) {
            if (body instanceof TableHead || body instanceof TableBody) {
                Node rowNode = body.getFirstChild();
                while (rowNode != null) {
                    if (rowNode instanceof TableRow) {
                        List<String> cells = new ArrayList<>();
                        Node cellNode = rowNode.getFirstChild();
                        while (cellNode != null) {
                            if (cellNode instanceof TableCell) {
                                StringBuilder sb = new StringBuilder();
                                extractText(cellNode, sb);
                                cells.add(sb.toString().strip());
                            }
                            cellNode = cellNode.getNext();
                        }
                        rows.add(cells);
                        headers.add(body instanceof TableHead);
                    }
                    rowNode = rowNode.getNext();
                }
            }
            body = body.getNext();
        }

        if (rows.isEmpty()) return;

        int colCount = rows.stream().mapToInt(List::size).max().orElse(1);

        // 创建 table block 本身
        ObjectNode tableBlock = mapper.createObjectNode();
        tableBlock.put("block_type", BLOCK_TABLE);
        ObjectNode tableContent = mapper.createObjectNode();
        tableContent.put("property", "1"); // 1: 1pt border
        tableContent.put("column_size", colCount);
        tableContent.set("column_width", mapper.createArrayNode()); // auto widths
        tableBlock.set("table", tableContent);
        target.add(tableBlock);
    }

    // ---- Inline elements ----

    private static ArrayNode buildInlineElements(Node parent) {
        ArrayNode elements = mapper.createArrayNode();
        Node child = parent.getFirstChild();
        while (child != null) {
            if (child instanceof Text t) {
                elements.add(textRun(t.getLiteral(), mapper.createObjectNode()));
            } else if (child instanceof Code c) {
                ObjectNode style = mapper.createObjectNode();
                style.put("inline_code", true);
                elements.add(textRun(c.getLiteral(), style));
            } else if (child instanceof Emphasis) {
                ObjectNode style = mapper.createObjectNode();
                style.put("italic", true);
                StringBuilder sb = new StringBuilder();
                extractText(child, sb);
                if (!sb.isEmpty()) elements.add(textRun(sb.toString(), style));
            } else if (child instanceof StrongEmphasis) {
                ObjectNode style = mapper.createObjectNode();
                style.put("bold", true);
                StringBuilder sb = new StringBuilder();
                extractText(child, sb);
                if (!sb.isEmpty()) elements.add(textRun(sb.toString(), style));
            } else if (child instanceof SoftLineBreak || child instanceof HardLineBreak) {
                elements.add(textRun("\n", mapper.createObjectNode()));
            } else if (child instanceof Link link) {
                ObjectNode style = mapper.createObjectNode();
                style.put("link", mapper.createObjectNode());
                ((ObjectNode) style.get("link")).put("url", link.getDestination());
                StringBuilder sb = new StringBuilder();
                extractText(child, sb);
                if (!sb.isEmpty()) elements.add(textRun(sb.toString(), style));
            } else if (child instanceof Image) {
                // skip images — Feishu image upload is complex
            } else {
                // 其他内联，递归
                Node inner = child.getFirstChild();
                while (inner != null) {
                    // Rebuild: we need to handle nested emphasis etc.
                    // For simplicity, extract text
                    if (inner instanceof Text t) {
                        elements.add(textRun(t.getLiteral(), mapper.createObjectNode()));
                    } else if (inner instanceof Code c) {
                        ObjectNode style = mapper.createObjectNode();
                        style.put("inline_code", true);
                        elements.add(textRun(c.getLiteral(), style));
                    }
                    inner = inner.getNext();
                }
            }
            child = child.getNext();
        }
        return elements;
    }

    private static ObjectNode textRun(String content, ObjectNode style) {
        ObjectNode element = mapper.createObjectNode();
        ObjectNode run = mapper.createObjectNode();
        run.put("content", content);
        run.set("text_element_style", style);
        element.set("text_run", run);
        return element;
    }

    // ---- Helpers ----

    private static void extractText(Node parent, StringBuilder sb) {
        Node child = parent.getFirstChild();
        while (child != null) {
            if (child instanceof Text t) {
                sb.append(t.getLiteral());
            } else if (child instanceof Code c) {
                sb.append(c.getLiteral());
            } else if (child instanceof SoftLineBreak || child instanceof HardLineBreak) {
                sb.append('\n');
            } else {
                extractText(child, sb);
            }
            child = child.getNext();
        }
    }

    /** Map language identifier to Feishu language ID */
    private static int mapLanguage(String info) {
        if (info == null || info.isBlank()) return 1; // PlainText
        String lang = info.toLowerCase(Locale.ROOT).trim();
        return switch (lang) {
            case "abap" -> 2;
            case "ada" -> 3;
            case "arduino" -> 6;
            case "asm", "assembly" -> 7;
            case "bash", "shell", "sh", "zsh" -> 8;
            case "basic" -> 9;
            case "c" -> 10;
            case "csharp", "c#" -> 11;
            case "cpp", "c++", "cxx" -> 12;
            case "clojure" -> 13;
            case "cmake" -> 14;
            case "coffeescript" -> 15;
            case "cobol" -> 16;
            case "css" -> 18;
            case "d" -> 19;
            case "dart" -> 20;
            case "delphi" -> 21;
            case "docker", "dockerfile" -> 22;
            case "elixir" -> 24;
            case "erlang" -> 25;
            case "fortran" -> 26;
            case "fsharp", "f#" -> 27;
            case "go", "golang" -> 28;
            case "gradle" -> 29;
            case "groovy" -> 30;
            case "haskell" -> 32;
            case "html" -> 33;
            case "java" -> 34;
            case "javascript", "js", "ecmascript" -> 35;
            case "json" -> 36;
            case "julia" -> 37;
            case "kotlin" -> 38;
            case "latex" -> 39;
            case "lisp" -> 40;
            case "logo" -> 41;
            case "lua" -> 42;
            case "makefile", "make" -> 44;
            case "markdown", "md" -> 45;
            case "matlab" -> 46;
            case "nginx" -> 48;
            case "objectivec", "objc" -> 49;
            case "ocaml" -> 50;
            case "pascal" -> 52;
            case "perl" -> 53;
            case "php" -> 54;
            case "powershell" -> 55;
            case "python", "py" -> 56;
            case "r" -> 57;
            case "ruby" -> 59;
            case "rust", "rs" -> 60;
            case "scala" -> 61;
            case "scheme" -> 62;
            case "sql" -> 64;
            case "swift" -> 65;
            case "tcl" -> 66;
            case "tex" -> 67;
            case "toml" -> 69;
            case "typescript", "ts" -> 70;
            case "vbnet", "vb.net" -> 72;
            case "verilog" -> 73;
            case "vhdl" -> 74;
            case "xml" -> 76;
            case "yaml", "yml" -> 77;
            default -> 1;
        };
    }
}
