// 润色的红笔批改（2026-10-18）：差分结果必须能还原出原文和新文。
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./mock-runtime.cjs');
const d=load('src/lib/textDiff.ts',{});
const back=(p,skip)=>p.filter(x=>x.k!==skip).map(x=>x.t).join('');

test('增删改都能还原两边原文',()=>{
 const cases=[['',''],['abc','abc'],['','新加'],['删光',''],
  ['这套流程她做过三百七十二次。误差从未超过两分钟。','这套流程她做过三百七十二次，误差从未超过两分钟。'],
  ['工厂往返列车上，赛琳娜没有','工厂往返的列车上，赛琳娜没'],['ABCABBA','CBABAC']];
 for(const [a,b] of cases){const p=d.diffText(a,b);assert.ok(p);assert.equal(back(p,'add'),a);assert.equal(back(p,'del'),b);}
});

test('只改一个标点就是一处',()=>{
 const p=d.diffText('三百七十二次。误差','三百七十二次，误差');
 assert.equal(d.countEdits(p),1);
 assert.deepEqual(JSON.parse(JSON.stringify(p.filter(x=>x.k!=='same').map(x=>[x.k,x.t]).sort())),[['add','，'],['del','。']]);
});

test('改动太多就放弃标红',()=>{
 assert.equal(d.diffText('一二三四五六七八九十','甲乙丙丁戊己庚辛壬癸',5),null);
});
