---
name: research-invoice
description: |
  A printable research invoice page — vendor/lab sender + billing recipient,
  line items table, tax breakdown, totals, and payment instructions. Use for
  APC charges, reagent orders, sequencing services, core facility bills, or
  legacy "invoice" / "bill" / "发票".
triggers:
  - "research invoice"
  - "apc invoice"
  - "reagent invoice"
  - "sequencing invoice"
  - "core facility bill"
  - "invoice"
  - "bill"
  - "billing statement"
  - "发票"
  - "账单"
od:
  mode: prototype
  platform: desktop
  scenario: science
  preview:
    type: html
    entry: index.html
  design_system:
    requires: true
    sections: [color, typography, layout, components]
  example_prompt: |
    Create an invoice from a university core facility billing a PI for 24
    hours of fMRI scanning — three line items (scan time, physio setup,
    data export), indirect cost rate, sales tax where applicable.
---

# Research Invoice Skill

Produce a single-page printable research invoice.

## Workflow

1. Read DESIGN.md.
2. Layout:
   - Top band: lab or vendor brand on the left, "INVOICE" + number + date + due date on the right.
   - Two columns: From (sender) / Bill to (PI or grants office) with addresses and grant codes.
   - Project ref + payment-terms strip (PO number, grant account, IRB study ID if relevant).
   - Line items table: description / qty / unit / amount (APC, reagents, sequencing lanes, etc.).
   - Right-aligned totals block: subtotal, indirect costs, tax, total due.
   - Payment instructions (wire, ACH, institutional payment portal).
   - Thank-you note + authorized signature line.
3. Print stylesheet @media print to remove backgrounds.

## Output contract

```
<artifact identifier="invoice-name" type="text/html" title="Research Invoice">
<!doctype html>...</artifact>
```
