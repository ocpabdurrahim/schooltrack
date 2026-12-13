#!/usr/bin/env python3
"""
Render docs/HOW-THIS-WAS-BUILT.txt as a PDF.

    python tools/make-handbook-pdf.py

The handbook is written as plain text, because that is what survives: it
diffs, it greps, and it opens on a phone with no reader installed. The PDF
is for printing and for sending to somebody, and it is GITIGNORED - the
.txt is the source, this only re-renders it.

The body is monospace on purpose. The handbook is full of ASCII tables,
folder trees and aligned columns, and a proportional font turns every one
of them into rubble.

    page      A4, 15mm margins  -> 510.2pt usable, and the widest line in
              the handbook is 84 characters
    body      Courier 9.5pt     -> 84 x 5.7pt = 478.8pt, which fits
    headings  Courier-Bold, and each PART starts a new page
    footer    Helvetica 8pt, page number centred

Keep lines in the .txt at or under 84 characters or they will run into
the right margin. This script says so, loudly, rather than cropping them.
"""
import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

SRC = 'docs/HOW-THIS-WAS-BUILT.txt'
OUT = 'docs/HOW-THIS-WAS-BUILT.pdf'

MARGIN = 42.52           # 15mm
BODY, SIZE, LEADING = 'Courier', 9.5, 11.4
BOLD, FOOT, FOOT_SIZE = 'Courier-Bold', 'Helvetica', 8.0
WIDTH, HEIGHT = A4
USABLE = WIDTH - 2 * MARGIN
MAX_CHARS = int(USABLE / (SIZE * 0.6))


def is_banner(line):
    return len(line) > 8 and set(line.strip()) == {'='}


def main():
    lines = open(SRC, encoding='utf-8').read().splitlines()

    too_long = [(n, len(t)) for n, t in enumerate(lines, 1) if len(t) > MAX_CHARS]
    if too_long:
        print(f'{len(too_long)} line(s) wider than {MAX_CHARS} characters:', file=sys.stderr)
        for n, w in too_long[:10]:
            print(f'  line {n}: {w} chars', file=sys.stderr)
        sys.exit(1)

    c = canvas.Canvas(OUT, pagesize=A4)
    c.setTitle('How SchoolTrack was built')
    c.setAuthor('Abdur Rahim')

    top = HEIGHT - MARGIN
    bottom = MARGIN + 2 * LEADING          # room for the footer
    y = top
    page = 1

    def footer():
        c.setFont(FOOT, FOOT_SIZE)
        c.drawCentredString(WIDTH / 2, MARGIN * 0.6, str(page))

    def new_page():
        nonlocal y, page
        footer()
        c.showPage()
        page += 1
        y = top

    # A PART heading is three lines: banner, title, banner. Starting one on a
    # fresh page is what keeps the thing navigable on paper.
    starts = set()
    for i, line in enumerate(lines):
        if line.startswith('PART ') and i and is_banner(lines[i - 1]):
            starts.add(i - 1)

    for i, line in enumerate(lines):
        if i in starts and y < top:
            new_page()
        if y < bottom:
            new_page()
        bold = is_banner(line) or line.startswith('PART ')
        c.setFont(BOLD if bold else BODY, SIZE)
        if line.strip():
            c.drawString(MARGIN, y - SIZE, line)
        y -= LEADING

    footer()
    c.save()
    print(f'{OUT}: {page} pages, {len(lines)} lines, '
          f'widest {max(len(t) for t in lines)} of {MAX_CHARS} chars')


if __name__ == '__main__':
    main()
