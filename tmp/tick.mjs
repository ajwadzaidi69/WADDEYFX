const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089'); let n = 0;
ws.onopen = () => ws.send(JSON.stringify({ ticks: 'frxXAUUSD', subscribe: 1 }));
ws.onmessage = e => { const m = JSON.parse(e.data); console.log('TICK', JSON.stringify(m.tick || m.error)); if (++n >= 3) process.exit(0); };
setTimeout(() => process.exit(0), 20000);
