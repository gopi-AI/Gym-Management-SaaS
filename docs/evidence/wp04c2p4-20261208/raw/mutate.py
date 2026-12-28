"""WP-04C2-P4 behavioural-control mutations (isolated copy only).

Usage: python3 mutate.py <CONTROL_ID> <path-to-file-in-iso>

Each mutation replaces exactly one distinct fragment. A fragment that does not
match exactly once is a control-setup failure, never a detection.
"""
import sys
from pathlib import Path

MUTATIONS = {
    # P4-C1 — reintroduce the hardcoded provider currency literal.
    "C1": [
        (
            "          currency: currencyCode,\n",
            "          currency: 'usd',\n",
        )
    ],
    # P4-C2 — derive the currency from the mutable organization setting instead
    # of the authoritative transaction.
    "C2": [
        (
            "      .select('invoice.currency', 'currency')\n"
            "      .from('FINANCE_INVOICES', 'invoice')\n"
            "      .where('invoice.id = :invoiceId AND invoice.organization_id = :organizationId', {\n"
            "        invoiceId: payment.invoice_id,\n"
            "        organizationId: payment.organization_id,\n"
            "      })\n",
            "      .select('organization.currency', 'currency')\n"
            "      .from('TENANCY_ORGANIZATIONS', 'organization')\n"
            "      .where('organization.id = :organizationId', {\n"
            "        organizationId: payment.organization_id,\n"
            "      })\n",
        )
    ],
    # P4-C3 — reintroduce the binary-float conversion with a fixed factor.
    #
    # The mutation keeps `scaled` a Decimal so it still types, but computes the
    # provider amount through the pre-P4 float expression: `1.005` becomes 100
    # instead of being refused, `0.1 + 0.2` becomes 30, and a malformed value
    # escapes the parser entirely.
    "C3": [
        (
            "  const scaled = parsed.times(`1${'0'.repeat(exponent)}`);\n",
            "  const scaled = parseMoney(String(Math.round(Number(String(amount)) * 100)));\n",
        )
    ],
    # P4-C4 — use an incorrect fixed scaling factor.
    "C4": [
        (
            "  const scaled = parsed.times(`1${'0'.repeat(exponent)}`);\n",
            "  const scaled = parsed.times('1000');\n",
        )
    ],
    # P4-C5 — bypass the provider capability gate (unknown currency -> USD).
    "C5": [
        (
            "  if (!Object.prototype.hasOwnProperty.call(PROVIDER_MINOR_UNIT_EXPONENTS, code)) {\n"
            "    throw new ProviderRequestRefusal(\n"
            "      PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED,\n"
            "      `The payment currency ${displayCurrency(currency)} cannot be sent to the payment provider; ` +\n"
            "        `only ${Object.keys(PROVIDER_MINOR_UNIT_EXPONENTS).join(', ')} are supported.`,\n"
            "    );\n"
            "  }\n",
            "  if (!Object.prototype.hasOwnProperty.call(PROVIDER_MINOR_UNIT_EXPONENTS, code)) {\n"
            "    return { code: 'USD', exponent: PROVIDER_MINOR_UNIT_EXPONENTS.USD };\n"
            "  }\n",
        )
    ],
    # P4-C6 — guess the currency of an unknown historical transaction.
    "C6": [
        (
            "  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';\n",
            "  if (currency === null || currency === undefined) return { code: 'USD', exponent: 2 };\n"
            "  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';\n",
        )
    ],
    # P4-C7 — bypass the provider maximum / unsafe-serialization gate.
    "C7": [
        (
            "  if (scaled.greaterThan(String(PROVIDER_MAX_MINOR_UNITS))) {\n",
            "  if (scaled.greaterThan('1e30')) {\n",
        )
    ],
}


def main() -> int:
    control, target = sys.argv[1], Path(sys.argv[2])
    edits = MUTATIONS[control]
    text = target.read_text()
    for old, new in edits:
        if text.count(old) != 1:
            print(f"MUTATION SETUP FAILURE: fragment found {text.count(old)} times in {target}")
            return 3
        text = text.replace(old, new)
    target.write_text(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
