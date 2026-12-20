package com.coastline.plms.application.data;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;

/** NFR-22: the CSV files are read and written as RFC 4180 describes. */
class CsvTest {

    @Test
    void writesAHeaderRowInUtf8WithQuotesWhereNeeded() {
        String csv = Csv.write(List.of(List.of("Title", "Notes"), List.of("Kitap, Türkçe", "He said \"yes\"\nThen left")));
        assertThat(csv).isEqualTo("﻿Title,Notes\r\n\"Kitap, Türkçe\",\"He said \"\"yes\"\"\nThen left\"\r\n");
    }

    @Test
    void readsWhatItWrites() {
        List<List<String>> rows = List.of(List.of("Type", "Title", "Tags"), List.of("Book", "Kitap, \"Türkçe\"", ""),
                List.of("DVD", "Line\nbreak", "a; b"));
        assertThat(Csv.parse(Csv.write(rows))).isEqualTo(rows);
    }

    @Test
    void acceptsSemicolonsAsSpreadsheetsWithATurkishLocaleSaveThem() {
        assertThat(Csv.parse("Type;Title\nBook;Dune, Messiah\n")).containsExactly(List.of("Type", "Title"),
                List.of("Book", "Dune, Messiah"));
    }

    @Test
    void anEmptyLastFieldAndNoFinalLineBreak() {
        assertThat(Csv.parse("a,b\n1,")).containsExactly(List.of("a", "b"), List.of("1", ""));
    }
}
