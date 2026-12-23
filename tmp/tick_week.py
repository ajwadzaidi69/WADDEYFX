"""Tick XAUUSD Dukascopy untuk satu minggu (Isnin-Jumaat). Guna: tick_week.py <0..12>. Tulis ticks.bin: float64 [t, bid, ask]"""
import lzma, struct, urllib.request, urllib.error, concurrent.futures as cf, datetime as dt, time, sys, array
n = int(sys.argv[1]); mon = dt.date(2026, 12, 14) - dt.timedelta(days=28 * n)
hrs = [(mon + dt.timedelta(days=d), h) for d in range(5) for h in range(24)]
def hour(x):
    d, h = x
    u = f'https://datafeed.dukascopy.com/datafeed/XAUUSD/{d.year}/{d.month-1:02d}/{d.day:02d}/{h:02d}h_ticks.bi5'
    for i in range(7):
        try:
            raw = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=12).read()
            if not raw: return []
            b = lzma.decompress(raw); t0 = dt.datetime(d.year, d.month, d.day, h, tzinfo=dt.timezone.utc).timestamp()
            return [v for ms, a, bd, _, _ in struct.iter_unpack('>IIIff', b) for v in (t0 + ms / 1000, bd / 1000, a / 1000)]
        except urllib.error.HTTPError as e:
            if e.code == 404: return []
            time.sleep(1 + i)
        except Exception: time.sleep(1 + i)
    return None
with cf.ThreadPoolExecutor(5) as ex: res = list(ex.map(hour, hrs))
out = array.array('d')
for r in res:
    if r: out.extend(r)
out.tofile(open('ticks.bin', 'wb'))
print('T minggu', mon, 'tick', len(out) // 3, 'jam gagal', sum(r is None for r in res), flush=True)
