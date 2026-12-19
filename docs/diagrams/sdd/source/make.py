import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from doclib import Doc
from docx.shared import Pt
import c1, c2, c3, c4

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE = os.path.join(HERE, 'SDD_Template.docx')
OUT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))  # docs/

ISSUE = '1.0'
DATE_LONG = '19 December 2026'
DATE_SHORT = '19.12.2026'

D = Doc(TEMPLATE, os.path.abspath(os.path.join(HERE, '..')))  # figures in docs/diagrams/sdd
pars = D.d.paragraphs
# title page
for p in pars:
    if p.text.startswith('SOFTWARE DESIGN DOCUMENT'):
        r0 = p.runs[0]
        for r in p.runs[1:]:
            r._r.getparent().remove(r._r)
        from docx.oxml import OxmlElement
        from docx.oxml.ns import qn
        for el in list(r0._r):
            if el.tag in (qn('w:t'), qn('w:br')):
                r0._r.remove(el)
        for i, line in enumerate(['SOFTWARE DESIGN DOCUMENT', 'for', 'Personal Library Management System', '(PLMS)']):
            if i:
                r0._r.append(OxmlElement('w:br'))
            t = OxmlElement('w:t'); t.text = line; r0._r.append(t)
        break
D.replace_everywhere('<Issue Number>', f'Issue {ISSUE}')
D.replace_everywhere('<Issue Date>', DATE_LONG)
D.replace_everywhere('<PROJECT NAME>', 'Personal Library Management System')
D.replace_everywhere('<LOGO>', 'Coastline\nSoftware')
D.replace_everywhere('Issue Date: Dec 2025', f'Issue Date: {DATE_SHORT}')
D.replace_everywhere('Issue No: 1.0', f'Issue No: {ISSUE}')
members = ['Ramazan Atakan Giray – 230104004011', 'Yalçın Eren Onat – 230104004002', 'Fatih Mehmet Serenli – 220104004012']
dots = [p for p in D.d.paragraphs if p.text.strip() == '…']
for p, m in zip(dots, members):
    p.runs[0].text = m
    for r in p.runs[1:]:
        r.text = ''
for p in D.d.paragraphs:
    if p.text.strip() == 'Prepared by':
        p.runs[0].text = 'Prepared by Coastline Software'
        for r in p.runs[1:]:
            r.text = ''
        break

D.cut_after_toc()
# (the template already breaks the page after the TOC)
c1.build(D)
c2.build(D)
c3.build(D)
c4.build(D)
# the template carries the name of its author
props = D.d.core_properties
props.author = props.last_modified_by = 'Coastline Software'
props.title = 'Software Design Document – Personal Library Management System (PLMS)'
props.subject = 'CSE 443 Project Deliverable #2'
out = os.path.join(OUT, 'CSE443_PLMS_SDD_Coastline.docx')
D.save(out)
print(out)
