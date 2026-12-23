"""Muat turun satu bahagian (30 hari) candle M1 XAUUSD Dukascopy. Guna: duka_part.py <nombor bahagian>"""
import lzma, struct, urllib.request, concurrent.futures as cf, datetime as dt, json, time, sys
part = int(sys.argv[1]); END = dt.date(2026, 12, 22)
URL = 'https://datafeed.dukascopy.com/datafeed/XAUUSD/{}/{:02d}/{:02d}/BID_candles_min_1.bi5'
days = [END - dt.timedelta(days=part * 30 + i) for i in range(30)]
days = [d for d in days if d.weekday() != 5]
def day(d):
    for i in range(6):
        try:
            raw = urllib.request.urlopen(urllib.request.Request(URL.format(d.year, d.month - 1, d.day), headers={'User-Agent': 'Mozilla/5.0'}), timeout=12).read()
            if not raw: return []
            data = lzma.decompress(raw); t0 = int(dt.datetime(d.year, d.month, d.day, tzinfo=dt.timezone.utc).timestamp()); out = []
            for k in range(0, len(data), 24):
                s, o, c, l, h, v = struct.unpack('>5if', data[k:k + 24])
                if v > 0: out.append([t0 + s, o / 1000, h / 1000, l / 1000, c / 1000])
            return out
        except urllib.error.HTTPError as e:
            if e.code == 404: return []
            time.sleep(1 + 2 * i)
        except Exception: time.sleep(1 + 2 * i)
    return None
with cf.ThreadPoolExecutor(3) as ex: res = list(ex.map(day, days))
bad = [str(d) for d, r in zip(days, res) if r is None]
json.dump({'bad': bad, 'c': sum([r for r in res if r], [])}, open(f'part{part}.json', 'w'))
print('PART', part, 'gagal', bad)
