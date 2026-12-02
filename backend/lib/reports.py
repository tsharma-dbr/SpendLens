"""Executive outputs: management PDF, PPTX deck, Excel workbook and Capstone overview PDF."""

import io
from datetime import datetime, timezone

import pandas as pd
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.util import Inches, Pt
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from lib.safety import safe_cell
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

EMERALD = colors.HexColor("#10B981")
INK = colors.HexColor("#0B0F12")
SLATE = colors.HexColor("#475569")


def _ascii(t: str) -> str:
    """Built-in PDF fonts lack subscript glyphs; write CO2 instead of CO₂."""
    return t.replace("₂", "2")


def money(x: float | None) -> str:
    return "—" if x is None else f"${x:,.0f}"


def kg(x: float) -> str:
    return f"{x / 1000:,.1f} t" if abs(x) >= 1000 else f"{x:,.0f} kg"


def _styles():
    ss = getSampleStyleSheet()
    ss.add(ParagraphStyle("H", parent=ss["Heading1"], fontName="Helvetica-Bold", fontSize=20, textColor=INK, spaceAfter=6))
    ss.add(ParagraphStyle("H2x", parent=ss["Heading2"], fontName="Helvetica-Bold", fontSize=13, textColor=INK,
                          spaceBefore=10, spaceAfter=6))
    ss.add(ParagraphStyle("Small", parent=ss["BodyText"], fontSize=8.5, leading=11, textColor=SLATE))
    ss.add(ParagraphStyle("Cell", parent=ss["BodyText"], fontSize=8.5, leading=10.5))
    return ss


def _table(rows: list[list], widths: list[float], ss) -> Table:
    data = [[Paragraph(str(c), ss["Cell"]) for c in r] for r in rows]
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), INK), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5F9")]),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")), ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    for i in range(len(rows[0])):
        data[0][i].style = ParagraphStyle("hd", parent=ss["Cell"], textColor=colors.white, fontName="Helvetica-Bold")
    return t


def _stamp() -> str:
    return datetime.now(timezone.utc).strftime("%d %b %Y, %H:%M UTC")


def report_pdf(ds: dict, d: dict, anomalies: list[dict], recs: list[dict]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=14 * mm,
                            bottomMargin=14 * mm, title="SpendLens Management Report")
    ss = _styles()
    W = A4[0] - 32 * mm
    el = [Paragraph("SpendLens — Management Report", ss["H"]),
          Paragraph(f"Dataset: <b>{ds['name']}</b> · {ds['row_count']:,} transactions · {ds.get('date_min')} to "
                    f"{ds.get('date_max')} · generated {_stamp()}", ss["Small"]), Spacer(1, 8)]
    kpis = [["Metric", "Value", "Metric", "Value"],
            ["Total spend", money(d["total_spend"]), "Total carbon", kg(d["total_co2e_kg"])],
            ["Latest month", f"{money(d['latest_month_spend'])} ({d['latest_month']})", "MoM change",
             "—" if d["mom_change_pct"] is None else f"{d['mom_change_pct']:+.1f}%"],
            ["Carbon intensity", f"{d['carbon_intensity_per_1k']} kg / $1k", "Cost per employee", money(d["cost_per_employee"])],
            ["Open anomalies", f"{d['open_anomalies']} ({d['high_risk_anomalies']} high/critical)", "Money at stake", money(d["amount_at_stake"])],
            ["Approved savings target", money(d["savings_target"]), "Savings achieved", money(d["savings_achieved"])]]
    el += [Paragraph("Key performance indicators", ss["H2x"]), _table(kpis, [W * .22, W * .28, W * .22, W * .28], ss)]

    months = d["by_month"][-12:]
    if months:
        dr = Drawing(W, 150)
        ch = VerticalBarChart()
        ch.x, ch.y, ch.width, ch.height = 30, 20, W - 40, 115
        ch.data = [[m["spend"] / 1000 for m in months]]
        ch.categoryAxis.categoryNames = [m["month"][2:] for m in months]
        ch.categoryAxis.labels.fontSize = 7
        ch.valueAxis.labels.fontSize = 7
        ch.valueAxis.valueMin = 0
        ch.bars[0].fillColor = EMERALD
        dr.add(ch)
        el += [Paragraph("Monthly spend, last 12 months ($k)", ss["H2x"]), dr]

    el += [Paragraph("Spend & carbon by category", ss["H2x"]),
           _table([["Category", "Spend", "Share", "Carbon"]] +
                  [[c["name"], money(c["spend"]), f"{c['share']}%", kg(c["co2e_kg"])] for c in d["by_category"]],
                  [W * .4, W * .22, W * .16, W * .22], ss)]
    el += [Paragraph("Top 10 vendors", ss["H2x"]),
           _table([["Vendor", "Category", "Spend", "Cumulative share"]] +
                  [[v["name"], v.get("category") or "", money(v["spend"]), f"{v.get('cumulative_share') or 0}%"]
                   for v in d["top_vendors"][:10]], [W * .34, W * .26, W * .2, W * .2], ss)]
    el += [PageBreak(), Paragraph("Unusual spend detected", ss["H2x"])]
    if anomalies:
        el.append(_table([["Severity", "Finding", "At stake", "Formula"]] +
                         [[a["severity"].upper(), a["title"], money(a["amount_at_stake"]), a["formula"]] for a in anomalies[:20]],
                         [W * .12, W * .34, W * .14, W * .4], ss))
    else:
        el.append(Paragraph("No anomalies detected for this dataset.", ss["BodyText"]))
    el.append(Paragraph("Recommendations & decisions", ss["H2x"]))
    if recs:
        el.append(_table([["Recommendation", "Status", "Authorship", "Stage", "Target", "Achieved"]] +
                         [[r["title"], r["status"], "Human-edited" if r["label"] == "human_edited" else "AI-drafted",
                           r["stage"].replace("_", " "), money(r["target_savings"]), money(r["achieved_savings"])] for r in recs[:20]],
                         [W * .34, W * .12, W * .14, W * .12, W * .14, W * .14], ss))
        approved = [r for r in recs if r["status"] == "approved"]
        for r in approved[:3]:
            el += [Paragraph(f"<b>{r['title']}</b> — approved by {r.get('reviewer') or 'reviewer'}", ss["BodyText"]),
                   Paragraph(f"30 days: {r['roadmap']['day_30']}<br/>60 days: {r['roadmap']['day_60']}<br/>90 days: {r['roadmap']['day_90']}",
                             ss["Small"]), Spacer(1, 4)]
    else:
        el.append(Paragraph("No recommendations drafted yet.", ss["BodyText"]))
    el += [Spacer(1, 10), Paragraph(
        "Method: all figures are computed deterministically from the transaction data (MongoDB aggregation). Carbon uses "
        "spend-based factors per category plus activity factors for travel distance and electricity kWh. AI (Claude Sonnet 4.5) "
        "only explains and drafts text; every recommendation requires human approval.", ss["Small"])]
    doc.build(el)
    return buf.getvalue()


def _slide_title(slide, text: str, sub: str | None = None):
    tb = slide.shapes.add_textbox(Inches(0.6), Inches(0.35), Inches(12), Inches(0.9))
    p = tb.text_frame.paragraphs[0]
    p.text = text
    p.font.size, p.font.bold, p.font.color.rgb = Pt(30), True, RGBColor(0x0B, 0x0F, 0x12)
    if sub:
        p2 = tb.text_frame.add_paragraph()
        p2.text = sub
        p2.font.size, p2.font.color.rgb = Pt(14), RGBColor(0x47, 0x55, 0x69)


def _bullets(slide, items: list[str], top=1.6, left=0.6, width=12.0, size=18):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(5))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, t in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = f"• {t}"
        p.font.size = Pt(size)
        p.space_after = Pt(8)


def deck_pptx(ds: dict, d: dict, anomalies: list[dict], recs: list[dict]) -> bytes:
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    blank = prs.slide_layouts[6]

    s = prs.slides.add_slide(blank)
    bg = s.background.fill
    bg.solid()
    bg.fore_color.rgb = RGBColor(0x0B, 0x0F, 0x12)
    tb = s.shapes.add_textbox(Inches(0.8), Inches(2.4), Inches(11.5), Inches(3))
    p = tb.text_frame.paragraphs[0]
    p.text = "SpendLens — Cost & Sustainability Review"
    p.font.size, p.font.bold, p.font.color.rgb = Pt(40), True, RGBColor(0xF0, 0xF4, 0xF8)
    p2 = tb.text_frame.add_paragraph()
    p2.text = f"{ds['name']} · {ds['row_count']:,} transactions · {ds.get('date_min')} to {ds.get('date_max')}"
    p2.font.size, p2.font.color.rgb = Pt(18), RGBColor(0x38, 0xD3, 0x9F)

    s = prs.slides.add_slide(blank)
    _slide_title(s, "Headline KPIs")
    cards = [("Total spend", money(d["total_spend"])), ("Total carbon", kg(d["total_co2e_kg"])),
             ("Carbon intensity", f"{d['carbon_intensity_per_1k']} kg/$1k"), ("Money at stake", money(d["amount_at_stake"])),
             ("MoM change", "—" if d["mom_change_pct"] is None else f"{d['mom_change_pct']:+.1f}%"),
             ("Cost / employee", money(d["cost_per_employee"]))]
    for i, (label, val) in enumerate(cards):
        x, y = 0.6 + (i % 3) * 4.1, 1.7 + (i // 3) * 2.5
        box = s.shapes.add_textbox(Inches(x), Inches(y), Inches(3.8), Inches(2))
        a = box.text_frame.paragraphs[0]
        a.text = label.upper()
        a.font.size, a.font.color.rgb = Pt(13), RGBColor(0x47, 0x55, 0x69)
        b = box.text_frame.add_paragraph()
        b.text = val
        b.font.size, b.font.bold, b.font.color.rgb = Pt(32), True, RGBColor(0x05, 0x96, 0x69)

    s = prs.slides.add_slide(blank)
    _slide_title(s, "Spend by category", "USD, full period")
    cd = CategoryChartData()
    cd.categories = [c["name"] for c in d["by_category"]]
    cd.add_series("Spend", [c["spend"] for c in d["by_category"]])
    gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Inches(0.6), Inches(1.5), Inches(12), Inches(5.6), cd)
    gf.chart.has_legend = False

    s = prs.slides.add_slide(blank)
    _slide_title(s, "Monthly spend vs carbon", "Last 12 months")
    months = d["by_month"][-12:]
    cd = CategoryChartData()
    cd.categories = [m["month"] for m in months]
    cd.add_series("Spend ($k)", [round(m["spend"] / 1000, 1) for m in months])
    cd.add_series("Carbon (t CO2e)", [round(m["co2e_kg"] / 1000, 1) for m in months])
    gf = s.shapes.add_chart(XL_CHART_TYPE.LINE_MARKERS, Inches(0.6), Inches(1.5), Inches(12), Inches(5.6), cd)
    gf.chart.has_legend = True
    gf.chart.legend.position = XL_LEGEND_POSITION.BOTTOM
    gf.chart.legend.include_in_layout = False

    s = prs.slides.add_slide(blank)
    _slide_title(s, "Unusual spend detected", f"{len(anomalies)} findings · {money(sum(a['amount_at_stake'] for a in anomalies))} at stake")
    top = anomalies[:7]
    if top:
        tbl = s.shapes.add_table(len(top) + 1, 3, Inches(0.6), Inches(1.6), Inches(12), Inches(0.5 * (len(top) + 1))).table
        tbl.columns[0].width, tbl.columns[1].width, tbl.columns[2].width = Inches(1.6), Inches(8.2), Inches(2.2)
        for j, h in enumerate(["Severity", "Finding", "At stake"]):
            tbl.cell(0, j).text = h
        for i, a in enumerate(top, start=1):
            for j, v in enumerate([a["severity"].upper(), a["title"], money(a["amount_at_stake"])]):
                tbl.cell(i, j).text = v
                tbl.cell(i, j).text_frame.paragraphs[0].font.size = Pt(13)
    else:
        _bullets(s, ["No anomalies detected."])

    s = prs.slides.add_slide(blank)
    _slide_title(s, "Recommendations & 30-60-90 roadmap")
    approved = [r for r in recs if r["status"] == "approved"] or recs
    if approved:
        r = approved[0]
        tag = "Human-approved" if r["status"] == "approved" else "AI-drafted, pending review"
        _bullets(s, [f"{r['title']} ({tag}) — target {money(r['target_savings'])}/yr",
                     f"30 days: {r['roadmap']['day_30']}", f"60 days: {r['roadmap']['day_60']}",
                     f"90 days: {r['roadmap']['day_90']}"] +
                 [f"Also: {x['title']} — {x['status']}" for x in approved[1:4]], size=16)
    else:
        _bullets(s, ["No recommendations yet — draft one from the Scenario Simulator or an anomaly."])

    s = prs.slides.add_slide(blank)
    _slide_title(s, "Method & governance")
    _bullets(s, ["Every number is computed deterministically from transaction data — repeatable and auditable.",
                 "Carbon: spend-based factors per category + activity factors (travel km, electricity kWh).",
                 "AI (Claude Sonnet 4.5) explains findings and drafts recommendations; it never changes figures.",
                 "Each recommendation is approved, edited or rejected by a person and logged in the audit trail."])
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def workbook_xlsx(d: dict, anomalies: list[dict], recs: list[dict]) -> bytes:
    buf = io.BytesIO()
    kpi_rows = [(k, v) for k, v in d.items() if not isinstance(v, list)]
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        pd.DataFrame(kpi_rows, columns=["KPI", "Value"]).to_excel(xw, sheet_name="KPIs", index=False)
        pd.DataFrame(d["by_month"]).to_excel(xw, sheet_name="Monthly", index=False)
        pd.DataFrame(d["by_category"]).drop(columns=["cumulative_share", "category"], errors="ignore").to_excel(xw, sheet_name="Categories", index=False)
        pd.DataFrame(d["by_department"]).drop(columns=["cumulative_share", "category"], errors="ignore").to_excel(xw, sheet_name="Departments", index=False)
        pd.DataFrame(d["top_vendors"]).to_excel(xw, sheet_name="Top vendors", index=False)
        pd.DataFrame([{"severity": a["severity"], "type": a["type"], "title": a["title"], "vendor": a["vendor"],
                       "amount_at_stake": a["amount_at_stake"], "co2e_kg": a["co2e_kg"], "formula": a["formula"],
                       "inputs": "; ".join(f"{k}={v}" for k, v in a["inputs"].items())} for a in anomalies]
                     or [{"severity": "", "title": "No anomalies"}]).to_excel(xw, sheet_name="Anomalies", index=False)
        pd.DataFrame([{"title": r["title"], "status": r["status"], "authorship": r["label"], "stage": r["stage"],
                       "target_savings": r["target_savings"], "achieved_savings": r["achieved_savings"],
                       "reviewer": r.get("reviewer")} for r in recs]
                     or [{"title": "No recommendations"}]).to_excel(xw, sheet_name="Recommendations", index=False)
        for ws in xw.sheets.values():
            for row in ws.iter_rows(min_row=2):
                for cell in row:
                    if isinstance(cell.value, str) and cell.value != safe_cell(cell.value):
                        cell.value = safe_cell(cell.value)
                        cell.data_type = "s"
            for col in ws.columns:
                ws.column_dimensions[col[0].column_letter].width = min(60, max(12, max(len(str(c.value or "")) for c in col[:200]) + 2))
    return buf.getvalue()


def capstone_pdf(sections: list[dict], stats: dict) -> bytes:
    buf = io.BytesIO()
    size = landscape(A4)
    doc = SimpleDocTemplate(buf, pagesize=size, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm,
                            bottomMargin=16 * mm, title="SpendLens Project Overview")
    ss = _styles()
    big = ParagraphStyle("big", parent=ss["BodyText"], fontSize=13, leading=19)
    W = size[0] - 40 * mm
    sec = {s["key"]: {**s, "text": _ascii(s["text"])} for s in sections}
    el = [Paragraph("SpendLens · Business Cost & Sustainability Advisor", ss["H"]),
          Paragraph("Capstone Project Overview — Topic 6", ss["Small"]), Spacer(1, 14),
          Paragraph("Project description", ss["H2x"]), Paragraph(sec["description"]["text"], big), Spacer(1, 8),
          Paragraph("Problem / opportunity", ss["H2x"]), Paragraph(sec["problem"]["text"], big), PageBreak(),
          Paragraph("How it works: raw data → observation → two alternatives → recommendation", ss["H"]), Spacer(1, 8),
          _table([["1. Raw data", "2. Observation", "3. Two alternative actions", "4. Recommendation"],
                  ["CSV/Excel upload (100k+ rows), auto column mapping, cleaning, dataset versions.",
                   "KPIs, carbon by scope, anomaly detector with visible formulas and money at stake.",
                   "Side-by-side scenarios with sliders: savings, CO2, payback, best/expected/worst, risks.",
                   "AI-drafted business case + 30-60-90 roadmap; human approve/edit/reject; tracked delivery."]],
                 [W / 4] * 4, ss), Spacer(1, 14),
          Paragraph("AI tools used", ss["H2x"]), Paragraph(sec["ai_tools"]["text"], big), PageBreak(),
          Paragraph("Outcomes & benefits", ss["H"]), Paragraph(sec["outcomes"]["text"], big), Spacer(1, 14),
          _table([["Transactions analysed", "Total spend", "Money at stake", "Carbon footprint", "Anomalies flagged"],
                  [f"{int(stats['transactions']):,}", money(stats["total_spend"]), money(stats["amount_at_stake"]),
                   kg(stats["total_co2e_kg"]), f"{int(stats['anomalies'])}"]], [W / 5] * 5, ss)]
    doc.build(el)
    return buf.getvalue()
