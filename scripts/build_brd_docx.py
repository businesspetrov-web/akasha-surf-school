# Builds deliverables/Akasha-BRD-v1.1.docx from docs/BRD.md, mirroring the styling of v1.0:
# A4, title page (indigo title, teal subtitle with yellow rule, metadata table), TOC page, teal header,
# "Страница X от Y" footer, Heading 1 on a new page, tables with indigo #3a2d5e header rows, 9 pt cells.
import re
import sys

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor, Twips

INDIGO = "3A2D5E"
TEAL = "2BB3B1"
YELLOW = "F2CF3B"
LAVENDER = "F3F1F8"
TEXT_W = 9638  # twips: 11906 - 2 * 1134

src, out, version = sys.argv[1], sys.argv[2], sys.argv[3]
lines = open(src, encoding="utf8").read().split("\n")

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Twips(11906), Twips(16838)
sec.top_margin, sec.bottom_margin = Twips(1247), Twips(1134)
sec.left_margin, sec.right_margin = Twips(1134), Twips(1134)
sec.header_distance = sec.footer_distance = Twips(720)
sec.different_first_page_header_footer = True

st = doc.styles
st["Normal"].font.name = "Calibri"
st["Normal"].font.size = Pt(10.5)
st["Normal"].element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")
for name, size, color in [("Heading 1", 17, INDIGO), ("Heading 2", 13.5, TEAL), ("Heading 3", 11.5, INDIGO)]:
    f = st[name].font
    f.size, f.bold, f.color.rgb = Pt(size), True, RGBColor.from_string(color)
    f.name = "Calibri"
    rf = st[name].element.rPr.rFonts
    for a in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        if rf.get(qn(a)) is not None:
            del rf.attrib[qn(a)]
    rf.set(qn("w:ascii"), "Calibri")
    rf.set(qn("w:hAnsi"), "Calibri")


def shade(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tcPr.append(shd)


def border(p, side, sz, color, space=4):
    pPr = p._p.get_or_add_pPr()
    bdr = pPr.find(qn("w:pBdr"))
    if bdr is None:
        bdr = OxmlElement("w:pBdr")
        pPr.append(bdr)
    b = OxmlElement(f"w:{side}")
    b.set(qn("w:val"), "single")
    b.set(qn("w:sz"), str(sz))
    b.set(qn("w:space"), str(space))
    b.set(qn("w:color"), color)
    bdr.append(b)


INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`)")


def add_inline(p, text, size=None, bold=False, color=None):
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            r = p.add_run(part[2:-2])
            r.bold = True
        elif part.startswith("`") and part.endswith("`"):
            r = p.add_run(part[1:-1])
            r.font.name = "Consolas"
            r._r.rPr.rFonts.set(qn("w:hAnsi"), "Consolas")
            r.font.color.rgb = RGBColor.from_string(INDIGO)
            r.font.size = Pt((size or 10.5) - 1 if size else 9.5)
            continue
        else:
            r = p.add_run(part)
            if bold:
                r.bold = True
        if size:
            r.font.size = Pt(size)
        if color:
            r.font.color.rgb = RGBColor.from_string(color)


def tight(p):
    pf = p.paragraph_format
    pf.space_after = Pt(0)
    pf.line_spacing = 1.0


def spacer():
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)


def page_break():
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def col_widths(rows):
    n = len(rows[0])
    w = []
    for c in range(n):
        lens = [len(re.sub(r"[*`]", "", r[c])) if c < len(r) else 0 for r in rows]
        longest = max(lens)
        avg = sum(lens) / len(lens)
        w.append(max(4.0, min(70.0, 0.5 * longest + 0.7 * avg)))
    total = sum(w)
    widths = [max(650, int(TEXT_W * x / total)) for x in w]
    diff = TEXT_W - sum(widths)
    widths[widths.index(max(widths))] += diff
    return widths


def set_widths(table, widths):
    tbl = table._tbl
    tblPr = tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tblPr.append(layout)
    grid = tbl.tblGrid
    for gc, w in zip(grid.findall(qn("w:gridCol")), widths):
        gc.set(qn("w:w"), str(w))
    for row in table.rows:
        for cell, w in zip(row.cells, widths):
            cell.width = Twips(w)


def add_table(rows, meta=False):
    ncols = len(rows[0])
    rows = [r + [""] * (ncols - len(r)) for r in rows]
    t = doc.add_table(rows=len(rows), cols=ncols)
    t.style = doc.styles["Table Grid"]
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    widths = [2431, 7207] if meta else col_widths(rows)
    for i, r in enumerate(rows):
        group_row = (not meta and i > 0 and r[0].startswith("**") and all(not c.strip() for c in r[1:]))
        for j, txt in enumerate(r):
            cell = t.cell(i, j)
            p = cell.paragraphs[0]
            tight(p)
            if meta:
                if j == 0:
                    shade(cell, LAVENDER)
                    add_inline(p, txt, bold=True)
                else:
                    add_inline(p, txt)
            elif i == 0:
                shade(cell, INDIGO)
                add_inline(p, txt, size=9, bold=True, color="FFFFFF")
            else:
                if group_row:
                    shade(cell, LAVENDER)
                add_inline(p, txt, size=9)
    if not meta:
        trPr = t.rows[0]._tr.get_or_add_trPr()
        trPr.append(OxmlElement("w:tblHeader"))
    set_widths(t, widths)
    spacer()
    return t


def parse_row(line):
    cells = line.strip().strip("|").split("|")
    return [c.strip() for c in cells]



HEADINGS = []


def bookmark(p, level):
    n = len(HEADINGS)
    name = f"_Toc{100000 + n}"
    bs = OxmlElement("w:bookmarkStart"); bs.set(qn("w:id"), str(n)); bs.set(qn("w:name"), name)
    be = OxmlElement("w:bookmarkEnd"); be.set(qn("w:id"), str(n))
    p._p.insert(1 if p._p.pPr is not None else 0, bs)
    p._p.append(be)
    HEADINGS.append((level, p.text, name))


def fld_run(parent, kind=None, instr=None, text=None):
    r = OxmlElement("w:r")
    if kind:
        fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), kind); r.append(fc)
    if instr:
        it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = instr; r.append(it)
    if text is not None:
        t = OxmlElement("w:t"); t.set(qn("xml:space"), "preserve"); t.text = text; r.append(t)
    parent.append(r)
    return r


def build_toc(anchor):
    paras = []
    for idx, (level, text, name) in enumerate(HEADINGS):
        p = anchor.insert_paragraph_before() if False else None
        paras.append((level, text, name))
    prev = anchor
    first = True
    created = []
    for level, text, name in paras:
        np_ = OxmlElement("w:p")
        pPr = OxmlElement("w:pPr")
        tabs = OxmlElement("w:tabs"); tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "right"); tab.set(qn("w:leader"), "dot"); tab.set(qn("w:pos"), "9628")
        tabs.append(tab); pPr.append(tabs)
        sp = OxmlElement("w:spacing"); sp.set(qn("w:after"), "40" if level == 2 else "60"); sp.set(qn("w:before"), "0" if level == 2 else "100"); pPr.append(sp)
        ind = OxmlElement("w:ind"); ind.set(qn("w:left"), "0" if level == 1 else "240"); pPr.append(ind)
        np_.append(pPr)
        if first:
            fld_run(np_, "begin"); fld_run(np_, instr=r' TOC \o "1-2" \h \z \u '); fld_run(np_, "separate")
            first = False
        hl = OxmlElement("w:hyperlink"); hl.set(qn("w:anchor"), name); hl.set(qn("w:history"), "1")
        r = fld_run(hl, text=text)
        if level == 1:
            rPr = OxmlElement("w:rPr"); b = OxmlElement("w:b"); rPr.append(b); r.insert(0, rPr)
        tr = OxmlElement("w:r"); tr.append(OxmlElement("w:tab")); hl.append(tr)
        fld_run(hl, "begin"); fld_run(hl, instr=rf" PAGEREF {name} \h "); fld_run(hl, "separate"); fld_run(hl, text=" "); fld_run(hl, "end")
        np_.append(hl)
        created.append(np_)
    fld_run(created[-1], "end")
    for np_ in created:
        prev._p.addnext(np_) if hasattr(prev, "_p") else prev.addnext(np_)
        prev = np_
    anchor._p.getparent().remove(anchor._p)
    settings = doc.settings.element
    uf = OxmlElement("w:updateFields"); uf.set(qn("w:val"), "true")
    settings.append(uf)

# ---- header / footer -----------------------------------------------------------------------
hp = sec.header.paragraphs[0]
hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
border(hp, "bottom", 4, TEAL)
add_inline(hp, f"Akasha Surf School — Бизнес изисквания (BRD) v{version}", size=8.5, color=TEAL)


def field(p, instr):
    def run():
        r = p.add_run()
        r.font.size = Pt(8.5)
        r.font.color.rgb = RGBColor.from_string(INDIGO)
        return r

    r = run()
    fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), "begin"); r._r.append(fc)
    r = run()
    it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = f" {instr} "; r._r.append(it)
    r = run()
    fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), "separate"); r._r.append(fc)
    r = run(); r.text = "1"
    r = run()
    fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), "end"); r._r.append(fc)


fp = sec.footer.paragraphs[0]
fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
add_inline(fp, "Страница ", size=8.5, color=INDIGO)
field(fp, "PAGE")
add_inline(fp, " от ", size=8.5, color=INDIGO)
field(fp, "NUMPAGES")

# ---- parse markdown ------------------------------------------------------------------------
i = 0
# skip html comment + H1 title
while i < len(lines) and (lines[i].startswith("<!--") or not lines[i].strip()):
    i += 1
title_line = lines[i]; i += 1
assert title_line.startswith("# ")
subtitle = title_line[2:].split("—", 1)[1].strip() if "—" in title_line else "BRD"

for _ in range(5):
    doc.add_paragraph()
p = doc.add_paragraph(); add_inline(p, "Akasha Surf School", size=34, bold=True, color=INDIGO)
p = doc.add_paragraph(); add_inline(p, f"{subtitle} v{version}", size=20, color=TEAL); border(p, "bottom", 36, YELLOW)
doc.add_paragraph()

# metadata table
while not lines[i].strip():
    i += 1
meta = []
while lines[i].startswith("|"):
    row = parse_row(lines[i])
    if not re.fullmatch(r"[\s|:-]*", lines[i]) and any(row):
        meta.append(row)
    i += 1
add_table(meta, meta=True)

page_break()
p = doc.add_paragraph(); add_inline(p, "Съдържание", size=17, bold=True, color=INDIGO)
toc_anchor = doc.add_paragraph()  # replaced after the body is built
page_break()

first_h1 = True
para_buf = []


def flush_para():
    global para_buf
    if para_buf:
        p = doc.add_paragraph()
        add_inline(p, " ".join(para_buf))
        para_buf = []


while i < len(lines):
    line = lines[i]
    s = line.strip()
    if not s:
        flush_para(); i += 1; continue
    if s == "---":
        flush_para(); i += 1; continue
    if s.startswith("|"):
        flush_para()
        rows = []
        while i < len(lines) and lines[i].strip().startswith("|"):
            if not re.fullmatch(r"[\s|:-]*", lines[i]):
                rows.append(parse_row(lines[i]))
            i += 1
        add_table(rows)
        continue
    if s.startswith("## "):
        flush_para()
        if not first_h1:
            page_break()
        first_h1 = False
        bookmark(doc.add_paragraph(s[3:], style="Heading 1"), 1)
        i += 1; continue
    if s.startswith("### "):
        flush_para()
        bookmark(doc.add_paragraph(s[4:], style="Heading 2"), 2)
        i += 1; continue
    if s.startswith("#### "):
        flush_para()
        doc.add_paragraph(s[5:], style="Heading 3")
        i += 1; continue
    if s.startswith(">"):
        flush_para()
        buf = []
        while i < len(lines) and lines[i].strip().startswith(">"):
            buf.append(lines[i].strip()[1:].strip()); i += 1
        p = doc.add_paragraph()
        pPr = p._p.get_or_add_pPr()
        shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), LAVENDER)
        border(p, "left", 24, INDIGO, space=6)
        pPr.append(shd)
        p.paragraph_format.left_indent = Twips(170)
        add_inline(p, " ".join(buf))
        spacer()
        continue
    m = re.match(r"^(\d+)\.\s+(.*)$", s)
    if m:
        flush_para()
        p = doc.add_paragraph()
        pf = p.paragraph_format
        pf.left_indent, pf.first_line_indent, pf.space_after = Twips(425), Twips(-283), Pt(2)
        pf.tab_stops.add_tab_stop(Twips(425))
        add_inline(p, f"{m.group(1)}.\t{m.group(2)}")
        i += 1; continue
    m = re.match(r"^[-*]\s+(.*)$", s)
    if m:
        flush_para()
        p = doc.add_paragraph()
        pf = p.paragraph_format
        pf.left_indent, pf.first_line_indent, pf.space_after = Twips(425), Twips(-283), Pt(2)
        pf.tab_stops.add_tab_stop(Twips(425))
        add_inline(p, f"•\t{m.group(1)}")
        i += 1; continue
    para_buf.append(s)
    i += 1
flush_para()
build_toc(toc_anchor)

cp = doc.core_properties
cp.title = f"Akasha Surf School — {subtitle} v{version}"
cp.author = "Павел Петров"
cp.language = "bg-BG"
doc.save(out)
print("saved", out)
