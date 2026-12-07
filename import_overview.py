#!/usr/bin/env python3
"""
Turn the "WIP Overview" Excel file into SQL that loads every beneficiary
into the app (one sheet per edition, e.g. "WIP overview A2", "WIP overview A3").

Usage:  python3 import_overview.py  WIP_Overview.xlsx  >  seed.sql
Then paste seed.sql into Supabase → SQL Editor and run it ONCE.

What it does per row:
  - creates the beneficiary (edition, name, business, sector, area, status,
    family members, employees, starting date = programme start)
  - grant / loan amounts (A3 sheets without a Grant column: whole amount = loan)
  - "Amount Repaid" becomes ONE opening repayment, dated today, marked as
    "balance before the app" — later payments are added in the app one by one
  - Challenges / Suggestions / Notes / Annual income go into the coordinator-only
    notes, so nothing from the sheet is lost.
"""
import sys, re, datetime
import openpyxl

# Programme length per edition (months); others get 24
PROGRAM_MONTHS_BY_EDITION = {"A2": 36}

HEADER_KEYS = {
    "owner name": "owner_name", "business name": "business_name", "business description": "business_description",
    "industrial sector": "sector", "geographic area": "geographic_area", "status": "marital_status",
    "n. family members": "dependents", "n. employees": "employees", "starting date": "start",
    "amount received (syp)": "received", "grant": "grant", "loan": "loan", "amount repaid (syp)": "repaid",
    "challenges": "challenges", "suggestions": "suggestions", "notes": "notes", "edition": "edition",
}

def q(v):
    # dollar-quoting: apostrophes or curly quotes inside the text can never break the SQL
    if v is None: return "null"
    t = str(v).strip().replace("$w$", "$ w$")
    return "$w$" + t + "$w$"

def number(v):
    if isinstance(v, (int, float)): return v
    if isinstance(v, str):
        s = v.replace(",", "").strip()
        if re.fullmatch(r"-?\d+(\.\d+)?", s): return float(s) if "." in s else int(s)
    return None   # "_", "(Himself)", formulas…

def clean_text(v):
    if v is None: return None
    s = str(v).strip()
    return None if s in ("", "_", "-") else s

def main(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=False)
    today = datetime.date.today().isoformat()
    out = ["-- WIP seed generated from " + path.split("/")[-1], "begin;"]
    warnings = []
    for ws in wb:
        rows, blank = [], 0
        for r in ws.iter_rows(values_only=True, max_col=40):   # sheet may claim ~1M rows: stop after 50 empty ones
            if any(c not in (None, "") for c in r): rows.append(r); blank = 0
            else:
                blank += 1
                if blank > 50: break
        hdr_i = next((i for i, r in enumerate(rows) if r and any(str(c).strip().lower() == "owner name" for c in r if c)), None)
        if hdr_i is None: continue
        hdr = [HEADER_KEYS.get(str(c).strip().lower().split(" july")[0] if c else "", None) for c in rows[hdr_i]]
        # "Annual Income ..." column
        for j, c in enumerate(rows[hdr_i]):
            if c and str(c).lower().startswith("annual income"): hdr[j] = "income"
        m = re.search(r"\b([A-Z]\d+)\s*$", ws.title.strip())
        sheet_edition = m.group(1) if m else None
        for r in rows[hdr_i + 1:]:
            d = {k: r[j] for j, k in enumerate(hdr) if k and j < len(r)}
            name = clean_text(d.get("owner_name"))
            if not name: continue
            edition = clean_text(d.get("edition")) or sheet_edition
            received = number(d.get("received")) or 0
            grant = number(d.get("grant"))
            loan = number(d.get("loan"))
            if loan is None and received: loan = received - (grant or 0)
            if loan is not None and loan <= 0: loan = None          # e.g. grant-only beneficiaries
            repaid = number(d.get("repaid")) or 0
            start = d.get("start")
            start = start.date().isoformat() if isinstance(start, datetime.datetime) else None
            if not start:
                warnings.append(f"{edition} {name}: no starting date – set to today, please correct in the app")
                start = today
            elif start > today:
                warnings.append(f"{edition} {name}: starting date {start} is in the future – please check")
            status = (clean_text(d.get("marital_status")) or "").lower() or None
            emp = d.get("employees")
            employees = 0 if isinstance(emp, str) and "himself" in emp.lower() else number(emp)
            notes = []
            if number(d.get("income")) is not None: notes.append(f"Annual income (overview sheet): {number(d.get('income')):,} SYP")
            for k, label in (("challenges", "Challenges"), ("suggestions", "Suggestions"), ("notes", "Notes")):
                if clean_text(d.get(k)): notes.append(f"{label}: {clean_text(d.get(k))}")
            out.append(f"""
with b as (
  insert into public.beneficiaries (edition, city, owner_name, business_name, business_description, sector, geographic_area,
    marital_status, dependents, employees, program_start_date, program_months, loan_amount, grant_amount)
  values ({q(edition)}, 'Aleppo', {q(name)}, {q(clean_text(d.get('business_name')))}, {q(clean_text(d.get('business_description')))},
    {q(clean_text(d.get('sector')))}, {q(clean_text(d.get('geographic_area')))}, {q(status)},
    {number(d.get('dependents')) if number(d.get('dependents')) is not None else 'null'}, {employees if employees is not None else 'null'},
    '{start}', {PROGRAM_MONTHS_BY_EDITION.get(edition, 24)}, {loan if loan else 'null'}, {grant if grant else 'null'})
  returning id
), n as (
  insert into public.private_notes (beneficiary_id, notes) select id, {q(chr(10).join(notes)) if notes else 'null'} from b
)
insert into public.repayments (beneficiary_id, paid_on, amount, note)
select id, '{today}', {repaid}, 'Repaid before the app (from overview sheet)' from b where {repaid} > 0;""")
    out.append("\ncommit;")
    if warnings:
        out.insert(1, "-- CHECK THESE:\n" + "\n".join("--   " + w for w in warnings))
    print("\n".join(out))
    for w in warnings: print("WARNING:", w, file=sys.stderr)

if __name__ == "__main__":
    main(sys.argv[1])
