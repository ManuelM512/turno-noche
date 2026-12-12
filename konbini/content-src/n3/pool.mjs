// Prints the kanji of the N3 target set not yet allocated in the draft allocation below.
import { taughtKanji } from './lib.mjs';
export const TARGET = [...new Set([...`政議民連対部内相定選米実関決全表戦経最現調化当約法性制治務成期取和機平加受続数記初指権支報済活原共得解交資予向際勝面告反判認参利組信在件側任求次昨論官増係感情投示変打直両式確果容必演歳争談能位置流格疑過局放常状球職与供役構割費付由難優夫収断石違消神番規術備宅害配警育席訪残想念助労例然限追商葉伝形景落退負渡失差末守若種美命福望非観察段横深申様財港識呼達良候程満敗値突路科積他処客否師登易速存飛殺号単座破除完降責捕危給苦迎園具辞因馬愛富彼未舞亡冷適婦寄込類余王返妻背熱宿険頼覚船途許抜便留罪努精散静婚喜浮絶幸押倒等老曲払庭徒勤遅居雑招困欠更刻賛抱犯恐息戻願絵越欲痛笑互束似列探逃遊迷夢君閉緒折草暮酒悲晴掛到寝盗吸陽御歯忘雪吹娘誤慣礼窓昔貧怒泳祖杯疲皆鳴腹煙眠怖頂箱髪忙才靴恥偶偉猫` + '保健康介護証税診可結無'])].filter((c) => !taughtKanji.has(c));
if (process.argv[1].endsWith('pool.mjs')) {
  const { NIGHTS } = await import('./draft.mjs');
  const used = new Map();
  for (const n of NIGHTS) for (const k of n.kanji) { if (used.has(k)) console.log('DUP', k, used.get(k), n.id); used.set(k, n.id); if (!TARGET.includes(k)) console.log('NOT IN TARGET', k, n.id); }
  const left = TARGET.filter((k) => !used.has(k));
  console.log('target', TARGET.length, 'used', used.size, 'left', left.length); console.log(left.join(''));
  for (const n of NIGHTS) if (n.kanji.length !== 10) console.log(n.id, n.kanji.length);
}
