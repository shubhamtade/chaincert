import io
import qrcode
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import cm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas

NAVY = HexColor("#14213d")
GOLD = HexColor("#b8892f")
CREAM = HexColor("#fdfaf2")
GREY = HexColor("#5b6275")


def _s(text) -> str:
    """Standard PDF fonts only support latin-1; replace the rest."""
    return str(text or "").encode("latin-1", "replace").decode("latin-1")


def _fit(c, text, font, size, max_w, min_size=16):
    while size > min_size and c.stringWidth(text, font, size) > max_w:
        size -= 1
    return size


def _spaced(c, x_center, y, text, font, size, spacing):
    w = c.stringWidth(text, font, size) + spacing * (len(text) - 1)
    t = c.beginText(x_center - w / 2, y)
    t.setFont(font, size)
    t.setCharSpace(spacing)
    t.textOut(text)
    c.drawText(t)


def render_certificate(*, human_id, issuer_name, holder_name, title, cred_type, grade, hours, description,
                       issued_on, expires_on, verify_url, chain_name, contract_address, chain_id) -> bytes:
    buf = io.BytesIO()
    W, H = landscape(A4)
    c = canvas.Canvas(buf, pagesize=(W, H), invariant=1)
    c.setTitle(_s(f"{title} - {holder_name}"))
    c.setAuthor(_s(issuer_name))
    c.setSubject(human_id)
    c.setKeywords("chaincert")
    c.setCreator("ChainCert")

    c.setFillColor(CREAM)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setStrokeColor(NAVY)
    c.setLineWidth(3)
    c.rect(0.9 * cm, 0.9 * cm, W - 1.8 * cm, H - 1.8 * cm)
    c.setStrokeColor(GOLD)
    c.setLineWidth(1.2)
    c.rect(1.3 * cm, 1.3 * cm, W - 2.6 * cm, H - 2.6 * cm)
    for (x, y) in [(1.3 * cm, 1.3 * cm), (W - 1.3 * cm, 1.3 * cm), (1.3 * cm, H - 1.3 * cm), (W - 1.3 * cm, H - 1.3 * cm)]:
        c.setFillColor(GOLD)
        c.circle(x, y, 4, stroke=0, fill=1)
    # header band
    c.setFillColor(NAVY)
    c.rect(1.3 * cm, H - 3.6 * cm, W - 2.6 * cm, 2.3 * cm, stroke=0, fill=1)
    c.setFillColor(white)
    iname = _s(issuer_name).upper()
    _spaced(c, W / 2, H - 2.5 * cm, iname[:60], "Helvetica-Bold", _fit(c, iname, "Helvetica-Bold", 20, W - 6 * cm, 11), 2)
    c.setFillColor(HexColor("#e6c677"))
    _spaced(c, W / 2, H - 3.15 * cm, _s(cred_type or "Certificate").upper()[:50], "Helvetica", 9.5, 3)

    cy = H - 5.2 * cm
    c.setFillColor(GREY)
    c.setFont("Times-Italic", 14)
    c.drawCentredString(W / 2, cy, "This certifies that")
    name = _s(holder_name)
    c.setFillColor(NAVY)
    size = _fit(c, name, "Times-BoldItalic", 44, W - 6 * cm)
    c.setFont("Times-BoldItalic", size)
    c.drawCentredString(W / 2, cy - 1.7 * cm, name)
    nw = c.stringWidth(name, "Times-BoldItalic", size)
    c.setStrokeColor(GOLD)
    c.setLineWidth(1)
    c.line(W / 2 - max(nw / 2, 4 * cm) - 0.5 * cm, cy - 2.1 * cm, W / 2 + max(nw / 2, 4 * cm) + 0.5 * cm, cy - 2.1 * cm)
    c.setFillColor(GREY)
    c.setFont("Times-Italic", 14)
    c.drawCentredString(W / 2, cy - 3.1 * cm, "has successfully completed")
    ttl = _s(title)
    c.setFillColor(NAVY)
    ts = _fit(c, ttl, "Helvetica-Bold", 26, W - 6 * cm, 14)
    c.setFont("Helvetica-Bold", ts)
    c.drawCentredString(W / 2, cy - 4.3 * cm, ttl)

    parts = []
    if grade:
        parts.append(f"Grade: {_s(grade)}")
    if hours:
        parts.append(f"Duration: {hours} hours")
    y = cy - 5.2 * cm
    if parts:
        c.setFillColor(GOLD)
        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(W / 2, y, "   |   ".join(parts))
        y -= 0.7 * cm
    if description:
        c.setFillColor(GREY)
        c.setFont("Helvetica", 10.5)
        for line in simpleSplit(_s(description), "Helvetica", 10.5, W - 12 * cm)[:3]:
            c.drawCentredString(W / 2, y, line)
            y -= 0.5 * cm

    # bottom row
    base = 3.6 * cm
    c.setStrokeColor(NAVY)
    c.setLineWidth(0.8)
    c.line(3 * cm, base, 9 * cm, base)
    c.setFillColor(NAVY)
    c.setFont("Helvetica-Bold", 10)
    c.drawCentredString(6 * cm, base - 0.5 * cm, "Authorized Signatory")
    c.setFont("Helvetica", 9)
    c.setFillColor(GREY)
    c.drawCentredString(6 * cm, base - 0.95 * cm, _s(issuer_name)[:50])

    c.setFillColor(NAVY)
    c.setFont("Helvetica", 10)
    c.drawCentredString(W / 2, base + 0.1 * cm, f"Issued on {issued_on}" + (f"   |   Valid until {expires_on}" if expires_on else ""))
    c.setFont("Helvetica-Bold", 10)
    c.drawCentredString(W / 2, base - 0.5 * cm, f"Certificate ID: {human_id}")
    c.setFont("Helvetica", 8.5)
    c.setFillColor(GREY)
    c.drawCentredString(W / 2, base - 1.05 * cm, f"Verify at {verify_url}")

    # QR bottom-right (3 cm)
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=10, border=4)
    qr.add_data(verify_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
    q = 3.0 * cm
    c.drawImage(ImageReader(img), W - 2.0 * cm - q, 2.0 * cm, q, q)
    c.setFont("Helvetica", 7.5)
    c.setFillColor(GREY)
    c.drawCentredString(W - 2.0 * cm - q / 2, 1.7 * cm, "Scan to verify")

    c.setFont("Helvetica", 7)
    c.drawCentredString(W / 2, 1.65 * cm, f"Secured on {chain_name} (chain {chain_id})  |  Contract {contract_address}")
    c.showPage()
    c.save()
    return buf.getvalue()
