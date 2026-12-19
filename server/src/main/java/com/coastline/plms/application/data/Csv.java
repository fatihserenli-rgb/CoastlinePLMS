package com.coastline.plms.application.data;

import java.util.ArrayList;
import java.util.List;

/**
 * CSV as in RFC 4180 (NFR-22): comma-separated, fields with a comma, a quote or a line break in double quotes, a quote
 * doubled. Files are written in UTF-8 with a byte order mark, so that spreadsheet programs show the Turkish letters.
 */
public final class Csv {

    /** The byte order mark of UTF-8 at the start of a written file. */
    public static final String BOM = "﻿";

    private Csv() {
    }

    public static String write(List<List<String>> rows) {
        StringBuilder sb = new StringBuilder(BOM);
        for (List<String> row : rows) {
            for (int i = 0; i < row.size(); i++) {
                if (i > 0) {
                    sb.append(',');
                }
                sb.append(field(row.get(i)));
            }
            sb.append("\r\n");
        }
        return sb.toString();
    }

    static String field(String v) {
        if (v == null) {
            return "";
        }
        if (v.contains(",") || v.contains("\"") || v.contains("\n") || v.contains("\r") || v.startsWith(" ")
                || v.endsWith(" ")) {
            return "\"" + v.replace("\"", "\"\"") + "\"";
        }
        return v;
    }

    /**
     * The rows of a CSV text (the byte order mark is skipped; a comma or a semicolon – as spreadsheet programs with a
     * Turkish locale save it – is accepted as the separator, decided by the header line).
     */
    public static List<List<String>> parse(String text) {
        String s = text.startsWith(BOM) ? text.substring(1) : text;
        int firstLineEnd = s.indexOf('\n');
        String header = firstLineEnd < 0 ? s : s.substring(0, firstLineEnd);
        char sep = header.chars().filter(c -> c == ';').count() > header.chars().filter(c -> c == ',').count() ? ';'
                : ',';
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        boolean any = false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (quoted) {
                if (c == '"') {
                    if (i + 1 < s.length() && s.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    field.append(c);
                }
            } else if (c == '"') {
                quoted = true;
                any = true;
            } else if (c == sep) {
                row.add(field.toString());
                field.setLength(0);
                any = true;
            } else if (c == '\r') {
                // part of \r\n
            } else if (c == '\n') {
                row.add(field.toString());
                rows.add(row);
                row = new ArrayList<>();
                field.setLength(0);
                any = false;
            } else {
                field.append(c);
                any = true;
            }
        }
        if (any || field.length() > 0) {
            row.add(field.toString());
            rows.add(row);
        }
        return rows;
    }
}
