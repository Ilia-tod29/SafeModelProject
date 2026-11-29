"""SMP five-year business model (base, conservative, optimistic). EUR. Feeds the tables in BUSINESS.md.

Every number below is an assumption unless a comment names a source. Change them here and re-run:
    python3 scripts/business_model.py
"""
YEARS = [2027, 2028, 2029, 2030, 2031]

# ---- prices (hypotheses, not validated with any buyer)
P_SCAN, P_FULL, P_SUB_MONTH, P_ONPREM = 12_000, 35_000, 4_000, 120_000
PILOT_DISCOUNT_2027 = 20_000          # first full assessment sold at 15k
PRICE_UPLIFT = [1.00, 1.00, 1.03, 1.06, 1.09]

# ---- volumes (base)
SCANS = [2, 4, 6, 8, 10]
FULL = [2, 6, 10, 15, 20]
SUBS_AVG = [0, 1, 4, 8, 13]           # average active subscriptions over the year
ONPREM = [0, 0.5, 1.5, 3, 4]          # licence-years
OTHER = [0, 0, 30_000, 60_000, 100_000]  # benchmark/data licences, training

# ---- team: FTE per year and loaded cost per FTE in 2027 terms
# Senior ML loaded ~69k/yr: net 4,500/month (DEV.BG range 3,116-5,830), employee 13.78% and employer ~19.62%
# contributions on the 2,300 insurable cap (from 1 Aug 2026), 10% income tax; ~75k with equipment and overhead.
ROLES = {
    "founders": ([3, 3, 3, 3, 3], [45_000, 62_000, 70_000, 78_000, 85_000]),  # own path, no wage growth applied
    "ml_senior": ([0, 1, 2, 3, 3], 75_000),
    "ml_mid": ([0.5, 1, 1.5, 2, 4], 55_000),
    "eo_scientist": ([0, 0.5, 1, 2, 2], 60_000),
    "bd_sales": ([0, 0.75, 1, 2, 2], 70_000),
    "security_compliance": ([0, 0.5, 1, 1, 1], 55_000),
    "ops_admin": ([0, 0, 0.5, 1, 1], 40_000),
}
WAGE_GROWTH = [1.00, 1.05, 1.10, 1.16, 1.22]
COMMISSION = 0.06
NON_PAYROLL = {
    "legal_ip_export": [25_000, 25_000, 30_000, 35_000, 40_000],
    "iso27001_security": [5_000, 45_000, 20_000, 25_000, 30_000],
    "compute_cloud": [6_000, 15_000, 30_000, 45_000, 60_000],
    "travel_events": [20_000, 40_000, 60_000, 80_000, 100_000],
    "office_it": [6_000, 20_000, 35_000, 50_000, 70_000],
    "insurance_accounting_other": [10_000, 18_000, 25_000, 35_000, 45_000],
}

# ---- funding counted in the base case
GRANTS = [75_000, 250_000, 200_000, 200_000, 0]   # CASSINI; DIANA + ESA PECS; EDF consortium share x2
EQUITY = [450_000, 0, 0, 0, 0]                    # pre-seed

# ---- delivery cost of one full assessment
DAYS_PER_FULL = [25, 20, 18, 16, 15]
DAY_COST = 75_000 / 210
COMPUTE_PER_FULL = 150   # measured: 266 s/chip worst case white-box on an M3 Max; 50 chips ~3.7 h


def revenue() -> list[float]:
    out = []
    for i in range(5):
        r = (SCANS[i] * P_SCAN + FULL[i] * P_FULL + SUBS_AVG[i] * P_SUB_MONTH * 12 + ONPREM[i] * P_ONPREM)
        r = r * PRICE_UPLIFT[i] + OTHER[i]
        out.append(r - (PILOT_DISCOUNT_2027 if i == 0 else 0))
    return out


def costs(rev: list[float]) -> tuple[list[float], list[float], list[float], list[float]]:
    payroll, fte = [0.0] * 5, [0.0] * 5
    for name, (n, c) in ROLES.items():
        for i in range(5):
            cost = c[i] if isinstance(c, list) else c * WAGE_GROWTH[i]
            payroll[i] += n[i] * cost
            fte[i] += n[i]
    commission = [COMMISSION * r for r in rev]
    other = [sum(v[i] for v in NON_PAYROLL.values()) for i in range(5)]
    return payroll, commission, other, fte


def k(x: float) -> str:
    return f"{x / 1000:,.0f}"


def main() -> None:
    rev = revenue()
    payroll, commission, other, fte = costs(rev)
    total = [payroll[i] + commission[i] + other[i] for i in range(5)]
    print("thousand EUR       " + "".join(f"{y:>9}" for y in YEARS))
    cash, rows = 0.0, {"revenue": rev, "payroll": payroll, "commission": commission, "other costs": other,
                       "total costs": total}
    for label, vals in rows.items():
        print(f"{label:<19}" + "".join(f"{k(v):>9}" for v in vals))
    ebitda = [rev[i] - total[i] for i in range(5)]
    print(f"{'EBITDA':<19}" + "".join(f"{k(v):>9}" for v in ebitda))
    print(f"{'grants':<19}" + "".join(f"{k(v):>9}" for v in GRANTS))
    print(f"{'equity':<19}" + "".join(f"{k(v):>9}" for v in EQUITY))
    ends = []
    for i in range(5):
        cash += ebitda[i] + GRANTS[i] + EQUITY[i]
        ends.append(cash)
    print(f"{'cash end':<19}" + "".join(f"{k(v):>9}" for v in ends))
    print(f"{'FTE':<19}" + "".join(f"{v:>9.2f}" for v in fte))
    recurring = [(SUBS_AVG[i] * P_SUB_MONTH * 12 + ONPREM[i] * P_ONPREM) * PRICE_UPLIFT[i] for i in range(5)]
    print(f"{'recurring share':<19}" + "".join(f"{(r / v if v else 0):>9.0%}" for r, v in zip(recurring, rev)))
    gm = [1 - (DAYS_PER_FULL[i] * DAY_COST + COMPUTE_PER_FULL) / (P_FULL * PRICE_UPLIFT[i]) for i in range(5)]
    print(f"{'GM full assessment':<19}" + "".join(f"{g:>9.0%}" for g in gm))

    no_grant_cash, low = 0.0, 0.0
    for i in range(5):
        no_grant_cash += ebitda[i] + EQUITY[i]
        low = min(low, no_grant_cash)
    print(f"\nwithout any grant: lowest cash {k(low)}k")
    print("conservative revenue (60%, one-year slip):", [k(0)] + [k(0.6 * rev[i - 1]) for i in range(1, 5)])
    print("optimistic revenue (+50%):               ", [k(1.5 * r) for r in rev])

    sam = 150 * 3 * 40_000 + 40 * 100_000   # orgs x models x spend per model + public buyers x spend
    print(f"SAM Europe ~{sam / 1e6:.0f}M EUR/yr; 2031 revenue = {rev[-1] / sam:.0%} of it")


if __name__ == "__main__":
    main()
