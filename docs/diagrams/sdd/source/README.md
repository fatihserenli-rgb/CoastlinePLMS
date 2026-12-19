# Source of the Software Design Document

The SDD (`docs/CSE443_PLMS_SDD_Coastline.docx` / `.pdf`) and its figures (`docs/diagrams/sdd/*.png`) are generated
from these files, so that the diagrams and the text can be changed and rebuilt consistently.

| File | Content |
|---|---|
| `uml.py` | Small UML drawing toolkit (classes, packages, components, nodes, states, use cases, sequence diagrams); writes SVG and renders PNG with headless Chromium |
| `figs.py`, `figs2.py`, `figs3.py` | The 19 figures of the SDD |
| `doclib.py` | Fills the course template `SDD_Template.docx` with python-docx |
| `c1.py` – `c4.py` | Text and tables of Sections 1 – 2, 3.1 – 3.2, 3.3 – 3.7 and 4 – 6 |
| `make.py` | Builds `docs/CSE443_PLMS_SDD_Coastline.docx` |
| `topdf.ps1` | Updates the table of contents and exports the PDF with Microsoft Word |

Requirements: Python 3 with `python-docx` and `Pillow`; Chromium or Chrome (path in `PLMS_CHROME`, default: the
Chromium installed by Playwright); Microsoft Word on Windows for the PDF.

```powershell
cd docs/diagrams/sdd/source
python figs3.py              # all figures (or one, e.g. python figs3.py 3.06)
python make.py               # docs/CSE443_PLMS_SDD_Coastline.docx
powershell -ExecutionPolicy Bypass -File topdf.ps1 -in "$PWD\..\..\..\CSE443_PLMS_SDD_Coastline.docx" -out "$PWD\..\..\..\CSE443_PLMS_SDD_Coastline.pdf" -updateToc
```
