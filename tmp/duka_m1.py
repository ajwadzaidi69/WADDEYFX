"""Ambil candle M1 XAUUSD (BID) setahun dari arkib Dukascopy, satu fail sehari. Simpan sebagai m1.json.gz: [[t,o,h,l,c], ...]."""
import lzma, struct, urllib.request, concurrent.futures as cf, datetime as dt, gzip, json, time, sys

URL = 'https://datafeed.dukascopy.com/datafeed/XAUUSD/{y}/{m:02d}/{d:02d}/BID_candles_min_1.bi5'
end = dt.datetime.utcnow().date() - dt.timedelta(days=1)
start = end - dt.timedelta(days=int(sys.argv[1]) if len(sys.argv) > 1 else 370)

def day(d):
    u = URL.format(y=d.year, m=d.month - 1, d=d.day)
    for i in range(8):
        try:
            raw = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read()
            break
        except Exception as e:
            if '404' in str(e): return d, []
            time.sleep(2 + 2 * i)
    else:
        return d, None
    if not raw: return d, []
    data = lzma.decompress(raw)
    t0 = int(dt.datetime(d.year, d.month, d.day, tzinfo=dt.timezone.utc).timestamp())
    out = []
    for i in range(0, len(data), 24):
        s, o, c, l, h, v = struct.unpack('>5if', data[i:i + 24])
        if v <= 0: continue   # minit tanpa dagangan (pasaran tutup)
        out.append([t0 + s, o / 1000, h / 1000, l / 1000, c / 1000])
    return d, out

days = [start + dt.timedelta(days=i) for i in range((end - start).days + 1)]
days = [d for d in days if d.weekday() != 5]
allc, miss, done = [], 0, set()
with cf.ThreadPoolExecutor(6) as ex:
    for d, c in ex.map(day, days):
        if c is None: miss += 1; continue
        done.add(d); allc.extend(c)
# cuba semula hari yang gagal, satu demi satu
retry = [d for d in days if d not in done]
for d in retry:
    _, c = day(d)
    if c is not None: allc.extend(c); miss -= 1
allc.sort(key=lambda x: x[0])
print('hari', len(days), 'gagal', miss, 'M1', len(allc), 'dari', dt.datetime.utcfromtimestamp(allc[0][0]), 'hingga', dt.datetime.utcfromtimestamp(allc[-1][0]), flush=True)
json.dump(allc, gzip.open('m1.json.gz', 'wt'))
