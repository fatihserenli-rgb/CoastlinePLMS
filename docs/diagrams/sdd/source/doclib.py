"""Fills the CSE443 SDD template (python-docx) in the style of the Coastline RAD."""
import copy, re, os
import docx
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Cm, Emu, RGBColor
from PIL import Image

HEAD_FILL = 'DCE6F1'
BULLET_NUM = 10        # numId of a bullet list in the template's numbering.xml
TABLE_W = 9072         # dxa, as in the RAD


class Doc:
    def __init__(self, template, fig_dir):
        self.d = docx.Document(template)
        self.fig_dir = fig_dir
        self.body = self.d.element.body
        self.portrait = True

    # ------------------------------------------------------------------ template
    def replace_everywhere(self, old, new):
        def fix_par(p):
            if old in p.text:
                full = p.text.replace(old, new)
                runs = p.runs
                # keep the formatting of the first run, rewrite the text (line breaks become new lines)
                for r in runs[1:]:
                    r._r.getparent().remove(r._r)
                r0 = runs[0]
                for el in list(r0._r):
                    if el.tag in (qn('w:t'), qn('w:br')):
                        r0._r.remove(el)
                for i, part in enumerate(full.split('\n')):
                    if i:
                        r0._r.append(OxmlElement('w:br'))
                    t = OxmlElement('w:t')
                    t.set(qn('xml:space'), 'preserve')
                    t.text = part
                    r0._r.append(t)
        for p in self.d.paragraphs:
            fix_par(p)
        for s in self.d.sections:
            for part in (s.header, s.first_page_header, s.footer, s.first_page_footer):
                for p in part.paragraphs:
                    fix_par(p)
                for t in part.tables:
                    for row in t.rows:
                        for c in row.cells:
                            for p in c.paragraphs:
                                fix_par(p)

    def cut_after_toc(self):
        """Removes the example body of the template after its table of contents (the TOC field stays)."""
        kids = list(self.body)
        # end of the TOC field: the last fldChar end in a toc paragraph
        last_toc = None
        for i, el in enumerate(kids):
            if el.tag == qn('w:p'):
                ps = el.find(qn('w:pPr'))
                st = ps.find(qn('w:pStyle')) if ps is not None else None
                if st is not None and st.get(qn('w:val')).lower().startswith('toc'):
                    last_toc = i
                elif last_toc is not None and el.findall('.//' + qn('w:fldChar')):
                    last_toc = i
        sect = kids[-1]
        for el in kids[last_toc + 1:-1]:
            self.body.remove(el)
        self.sect_final = sect

    # ------------------------------------------------------------------ text
    def _add_runs(self, p, text, size=None, italic=False, bold=False):
        # **bold**, *italic*
        parts = re.split(r'(\*\*[^*]+\*\*|\*[^*]+\*)', text)
        for part in parts:
            if not part:
                continue
            b, it, t = bold, italic, part
            if part.startswith('**') and part.endswith('**'):
                b, t = True, part[2:-2]
            elif part.startswith('*') and part.endswith('*') and len(part) > 2:
                it, t = True, part[1:-1]
            r = p.add_run(t)
            if b: r.bold = True
            if it: r.italic = True
            if size: r.font.size = Pt(size)
        return p

    def h1(self, text):
        return self.d.add_paragraph(text, style='Heading 1')

    def h2(self, text):
        return self.d.add_paragraph(text, style='Heading 2')

    def h3(self, text):
        return self.d.add_paragraph(text, style='Heading 3')

    def p(self, text, after=None, keep=False, align=None):
        par = self.d.add_paragraph()
        self._add_runs(par, text)
        par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY if align is None else align
        if after is not None:
            par.paragraph_format.space_after = Pt(after)
        if keep:
            par.paragraph_format.keep_with_next = True
        return par

    def bullets(self, items, level=0):
        for it in items:
            par = self.d.add_paragraph(style='List Paragraph')
            pPr = par._p.get_or_add_pPr()
            numPr = OxmlElement('w:numPr')
            il = OxmlElement('w:ilvl'); il.set(qn('w:val'), str(level))
            ni = OxmlElement('w:numId'); ni.set(qn('w:val'), str(BULLET_NUM))
            numPr.append(il); numPr.append(ni)
            pPr.append(numPr)
            par.paragraph_format.left_indent = Cm(1.0)
            par.paragraph_format.first_line_indent = Cm(-0.5)
            par.paragraph_format.space_after = Pt(3)
            par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            self._add_runs(par, it)
        par.paragraph_format.space_after = Pt(8)  # the next paragraph does not stick to the list

    def caption(self, text, before=0, after=10, keep=False):
        par = self.d.add_paragraph()
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER
        par.paragraph_format.space_after = Pt(after)
        par.paragraph_format.space_before = Pt(before)
        if keep:
            par.paragraph_format.keep_with_next = True
        r = par.add_run(text)
        r.italic = True
        r.font.size = Pt(9)
        return par

    def table_title(self, text):
        par = self.d.add_paragraph()
        par.paragraph_format.keep_with_next = True
        par.paragraph_format.space_before = Pt(6)
        par.paragraph_format.space_after = Pt(4)
        r = par.add_run(text)
        r.bold = True
        r.font.size = Pt(9.5)
        return par

    # ------------------------------------------------------------------ tables
    def table(self, header, rows, widths, size=8.5, title=None, first_bold=False, total=None):
        """widths in cm (relative); the table is TABLE_W wide (portrait) or wider on landscape pages."""
        if title:
            self.table_title(title)
        tw = total or (TABLE_W if self.portrait else 13900)
        s = sum(widths)
        dx = [int(tw * w / s) for w in widths]
        dx[-1] = tw - sum(dx[:-1])
        t = self.d.add_table(rows=1 + len(rows), cols=len(header))
        t.style = self.d.styles['Table Grid']
        tbl = t._tbl
        tblPr = tbl.tblPr
        for tag in ('w:tblW',):
            for el in tblPr.findall(qn(tag)):
                tblPr.remove(el)
        tblW = OxmlElement('w:tblW'); tblW.set(qn('w:w'), str(tw)); tblW.set(qn('w:type'), 'dxa'); tblPr.append(tblW)
        jc = OxmlElement('w:jc'); jc.set(qn('w:val'), 'center'); tblPr.append(jc)
        lay = OxmlElement('w:tblLayout'); lay.set(qn('w:type'), 'fixed'); tblPr.append(lay)
        grid = tbl.tblGrid
        for gc, w in zip(grid.findall(qn('w:gridCol')), dx):
            gc.set(qn('w:w'), str(w))
        for ri, row in enumerate(t.rows):
            vals = header if ri == 0 else rows[ri - 1]
            if ri == 0:
                trPr = row._tr.get_or_add_trPr()
                th = OxmlElement('w:tblHeader'); trPr.append(th)
            else:
                trPr = row._tr.get_or_add_trPr()
                cs = OxmlElement('w:cantSplit'); trPr.append(cs)
            for ci, cell in enumerate(row.cells):
                tcPr = cell._tc.get_or_add_tcPr()
                tcW = tcPr.find(qn('w:tcW'))
                if tcW is None:
                    tcW = OxmlElement('w:tcW'); tcPr.append(tcW)
                tcW.set(qn('w:w'), str(dx[ci])); tcW.set(qn('w:type'), 'dxa')
                if ri == 0:
                    shd = OxmlElement('w:shd'); shd.set(qn('w:val'), 'clear'); shd.set(qn('w:color'), 'auto'); shd.set(qn('w:fill'), HEAD_FILL)
                    tcPr.append(shd)
                text = vals[ci] if ci < len(vals) else ''
                lines = text.split('\n') if isinstance(text, str) else text
                par = cell.paragraphs[0]
                for li, line in enumerate(lines):
                    if li:
                        par = cell.add_paragraph()
                    par.paragraph_format.space_before = Pt(1)
                    par.paragraph_format.space_after = Pt(1)
                    par.alignment = WD_ALIGN_PARAGRAPH.LEFT
                    bullet = line.startswith('• ')
                    self._add_runs(par, line, size=size, bold=(ri == 0) or (first_bold and ci == 0))
        sp = self.d.add_paragraph()
        sp.paragraph_format.space_after = Pt(2)
        sp.paragraph_format.line_spacing = Pt(8)
        return t

    # ------------------------------------------------------------------ pages and figures
    def _new_section(self, landscape):
        sec = self.d.add_section(WD_SECTION.NEW_PAGE)
        # the paragraph that carries the section break takes no space (otherwise it can cause an empty page)
        brk = self.d.paragraphs[-1]
        if brk._p.pPr is not None and brk._p.pPr.find(qn('w:sectPr')) is not None:
            brk.paragraph_format.space_before = brk.paragraph_format.space_after = Pt(0)
            brk.paragraph_format.line_spacing = Pt(1)
        sec.different_first_page_header_footer = False
        w, h = Cm(21.0), Cm(29.7)
        if landscape:
            sec.orientation = WD_ORIENT.LANDSCAPE
            sec.page_width, sec.page_height = h, w
        else:
            sec.orientation = WD_ORIENT.PORTRAIT
            sec.page_width, sec.page_height = w, h
        for side in ('left_margin', 'right_margin', 'top_margin', 'bottom_margin'):
            setattr(sec, side, Emu(899795))
        self.portrait = not landscape
        return sec

    def landscape(self):
        if self.portrait:
            self._new_section(True)

    def portrait_again(self):
        if not self.portrait:
            self._new_section(False)

    def page_break(self):
        par = self.d.add_paragraph()
        par.add_run().add_break(WD_BREAK.PAGE)

    def figure(self, name, caption, max_w=24.6, max_h=13.0):
        path = os.path.join(self.fig_dir, f'fig-{name}.png')
        im = Image.open(path)
        ratio = im.height / im.width
        w = max_w
        if w * ratio > max_h:
            w = max_h / ratio
        par = self.d.add_paragraph()
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER
        par.paragraph_format.keep_with_next = True
        par.paragraph_format.space_after = Pt(4)
        par.add_run().add_picture(path, width=Cm(w))
        self.caption(caption)

    def fig_page(self, name, caption, intro=None):
        """A figure alone on a landscape page."""
        self.landscape()
        if intro:
            self.p(intro)
        self.figure(name, caption, max_h=13.0 if not intro else 12.0)

    def save(self, path):
        # the final sectPr of the template must stay last; python-docx keeps it
        self.d.save(path)
