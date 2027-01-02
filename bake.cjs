// 顔・手・足の形を計算して、同梱ファイル shapes.data.js と、あとから読む shapes.iai.js に書き出す。shapes.js を直したら、このフォルダで  node bake.cjs  を1回実行する
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), os = require('node:os');
const Shapes = require('./shapes.js');
if (!isMainThread) { for (const n of workerData) parentPort.postMessage([n, Shapes.make(n)]); return; }      // 形ごとに手分けして計算する
(async () => {
  const t = Date.now(), all = {}, left = [...Shapes.NAMES], seats = Math.max(1, Math.min(6, os.cpus().length - 2)), lots = Array.from({ length: seats }, () => []);
  left.sort((a, b) => /head(?!crowd)/.test(b) - /head(?!crowd)/.test(a)).forEach((n, i) => lots[i % seats].push(n));      // 重い顔から先に配る
  await Promise.all(lots.filter(l => l.length).map(l => new Promise((ok, ng) => { const w = new Worker(__filename, { workerData: l }); w.on('message', ([n, s]) => { all[n] = s; }); w.on('error', ng); w.on('exit', ok); })));
  for (const [file, name, list] of [['shapes.data.js', 'SHAPES_DATA', Shapes.NAMES.filter(n => !Shapes.LATER.includes(n))], ['shapes.iai.js', 'SHAPES_IAI', Shapes.LATER]]) {
    const z = zlib.gzipSync(Shapes.pack(Object.fromEntries(list.map(n => [n, all[n]]))), { level: 9 }), out = path.join(__dirname, file);
    fs.writeFileSync(out, `/* 自動で作ったファイル。直接は直さない。shapes.js を直したら node bake.cjs で作り直す */\nwindow.${name} = '${z.toString('base64')}';\n`);
    console.log(`${file}: ${list.length}個の形、${(fs.statSync(out).size / 1048576).toFixed(1)}MB`);
  }
  console.log(`${((Date.now() - t) / 1000).toFixed(1)}秒`);
})();
