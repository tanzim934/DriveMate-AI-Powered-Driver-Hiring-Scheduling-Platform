from decimal import Decimal, ROUND_HALF_UP


PLATFORM_COMMISSION_PERCENT = 10


def commission_for(fare):
    """Calculate the platform's commission, rounded to the nearest taka."""
    amount = Decimal(fare) * Decimal(PLATFORM_COMMISSION_PERCENT) / Decimal(100)
    return int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def summarize_fares(fares):
    fares = [int(fare) for fare in fares]
    gross_fares = sum(fares)
    platform_revenue = sum(commission_for(fare) for fare in fares)
    return {
        "completed_trips": len(fares),
        "gross_fares": gross_fares,
        "platform_revenue": platform_revenue,
        "driver_earnings": gross_fares - platform_revenue,
        "commission_percent": PLATFORM_COMMISSION_PERCENT,
    }
