"""European gas reference price: TTF day-ahead quotes via Gasradar.nl (CC BY 4.0).

Keeps the historical 'eia' name (raw_eia table and file keys) for the rest of the
pipeline; only the feed behind it changed from Henry Hub to TTF.
"""
import sys
from datetime import date

from ingest.common import get_conn, load_env, run_requests

CSV_URL = "https://gasradar.nl/data/gasprijs-per-dag.csv"


def daily_requests():
    today = date.today()
    return [{"url": CSV_URL,
             "input_file_name": f"eia_daily/GAS/eia_gas_{today.strftime('%Y%m%d')}.json"}]


def historical_requests():
    today = date.today()
    return [{"url": CSV_URL,
             "input_file_name": f"eia_historical/GAS/eia_gas_history_{today.year}.json"}]


def run(historical=False):
    load_env()
    conn = get_conn()
    try:
        tier = "historical" if historical else "daily"
        reqs = historical_requests() if historical else daily_requests()
        print(f"[eia] storing {len(reqs)} payload(s)")
        print(f"[eia] stored {run_requests(conn, 'raw_eia', reqs, tier)}")
    finally:
        conn.close()


if __name__ == "__main__":
    run(historical="--historical" in sys.argv)
