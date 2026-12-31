"""Split the supplied tickets without changing their images or QR codes.

Run with: uv run --with pymupdf python scripts/prepare-tickets.py SOURCE.pdf
The password is entered interactively and never saved in this repository.
"""
from pathlib import Path
import getpass
import sys
import pymupdf

root = Path(__file__).resolve().parents[1]
source = pymupdf.open(sys.argv[1])
assert len(source) == 10, 'Expected the original 10-page Wasabi document'
password = getpass.getpass('PDF password: ')
assignments = {
    26: ['nico', 'luca', 'valen', 'lucho', 'julian', 'santi'],
    19: ['nico', 'luca', 'valen', 'lucho'],
}
used = set()
for day, people in assignments.items():
    folder = root / 'entradas' / f'2027-01-{day}'
    folder.mkdir(parents=True, exist_ok=True)
    for index, person in enumerate(people):
        page = index if day == 26 else index + 6
        assert page not in used
        used.add(page)
        ticket = pymupdf.open()
        ticket.insert_pdf(source, from_page=page, to_page=page)
        path = folder / f'{person}.pdf'
        ticket.save(path, encryption=pymupdf.PDF_ENCRYPT_AES_256,
                    user_pw=password, owner_pw=password,
                    permissions=pymupdf.PDF_PERM_PRINT | pymupdf.PDF_PERM_COPY)
        check = pymupdf.open(path)
        assert check.needs_pass and check.authenticate(password)
        assert len(check) == 1
        assert check[0].get_pixmap().samples == source[page].get_pixmap().samples
        print(f'{path.relative_to(root)} <- page {page + 1} (verified)')
assert len(used) == 10
