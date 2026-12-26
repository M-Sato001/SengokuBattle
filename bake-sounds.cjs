// 音源の mp3 を、同梱ファイル sounds.data.js に書き出す。音源を差し替えたら、このフォルダで  node bake-sounds.cjs  を1回実行する
// 元の mp3 は、となりの SengokuBattle_SoundSources フォルダに置く。このフォルダには入れない（音源をそのまま配ることは、配布元の規約で禁止されている）
// 同じ理由で、中身はそのままでは音として開けない形に変えて入れる
const fs = require('node:fs'), path = require('node:path'), dir = path.join(__dirname, '..', 'SengokuBattle_SoundSources'), names = fs.readdirSync(dir).filter(f => f.endsWith('.mp3')).sort();
const mask = b => { for (let i = 0, k = 0x51f15e; i < b.length; i++) { k = Math.imul(k ^ k >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; b[i] ^= k >>> 24; } return b; };      // もう一度かけると、元に戻る
const body = names.map(f => `${JSON.stringify(f.slice(0, -4))}: '${mask(fs.readFileSync(path.join(dir, f))).toString('base64')}'`).join(',\n');
fs.writeFileSync(path.join(__dirname, 'sounds.data.js'), `/* 自動で作ったファイル。直接は直さない。音源を差し替えたら node bake-sounds.cjs で作り直す
   The sounds in this file are licensed for use in this game only. Do not extract or redistribute them. */
window.soundData = (D => { const mask = ${mask}; return name => mask(Uint8Array.from(atob(D[name]), q => q.charCodeAt(0))); })({
${body}
});
`);
console.log(`${names.length}個の音を書き出しました: ${names.join(', ')}`);
