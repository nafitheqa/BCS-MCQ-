export const STORAGE_KEY = 'qa_mcq_v1';
export const ZOOM_KEY = 'qa_mcq_z_v2';
export const DEFAULT_ZOOM = 0.8;
export const ADMIN_CRED_KEY = 'qa_adm';
export const ADMIN_FAIL_KEY = 'qa_adm_f';
export const ADMIN_SESSION_KEY = 'qa_adm_in';
export const ADMIN_SESSION_TTL = 30 * 60 * 1000;

export const OPTION_LETTERS = 'ABCDEF';

export const PUBLIC_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vT6tix4fIfAIoTL-0al1d0bU2v0nwnEMdaAs1hrBKF9OJJqSkIYicoiKRNjGDIwTqRR-8VRoSbh5xjk/pubhtml';

export const SAMPLE_CSV =
  'Category,Que,Options,Ans,Definition\n"বাংলা সাহিত্য","জীবনানন্দ দাশের প্রথম কাব্যগ্রন্থ কোনটি?","বনলতা সেন | ধূসর পাণ্ডুলিপি | ঝরা পালক | মহাপৃথিবী","C","১৯২৭ সালে প্রকাশিত হয়।"\n"General Math","If 2x = 10, what is x?","2 | 5 | 10 | 20","B","Divide both sides by 2."\n';

export const SAMPLE_JSON = JSON.stringify(
  [
    {
      category: 'বাংলা সাহিত্য',
      que: 'জীবনানন্দ দাশের প্রথম কাব্যগ্রন্থ কোনটি?',
      options: ['বনলতা সেন', 'ধূসর পাণ্ডুলিপি', 'ঝরা পালক', 'মহাপৃথিবী'],
      ans: 'C',
      definition: '১৯২৭ সালে প্রকাশিত হয়।',
    },
  ],
  null,
  2,
);

export const SAMPLE_TXT = `Category: General English

Que: Choose the synonym of 'obsequious'.
Options:
A) defiant
B) obscure
C) servile
D) stubborn
Ans: C
Definition: Obsequious means fawning, servile.

Que: এই প্রশ্নে ব্যাখ্যা নেই
A) হ্যাঁ
B) না
Ans: A
`;

export const APPS_SCRIPT_CODE = String.raw`const TOKEN = 'CHANGE-THIS-SECRET';   // নিজের গোপন কোড দিন
const SHEET_NAME = '';                 // খালি = প্রথম ট্যাব

function sh_(){var ss=SpreadsheetApp.getActive();return SHEET_NAME?ss.getSheetByName(SHEET_NAME):ss.getSheets()[0];}
function norm_(s){return String(s==null?'':s).replace(/\s+/g,' ').trim().replace(/^['\u2018\u2019"\u201c\u201d]+/,'').toLowerCase();}
function cols_(sh){
  var h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(function(x){return String(x).toLowerCase().replace(/[^a-z0-9]/g,'');});
  function f(){for(var i=0;i<arguments.length;i++){var k=h.indexOf(arguments[i]);if(k>=0)return k;}return -1;}
  var c={cat:f('category','cat'),q:f('que','question','q'),opts:f('options','option'),ans:f('ans','answer'),exp:f('definition','explanation','def')};
  if(c.cat<0||c.q<0||c.opts<0||c.ans<0)throw new Error('Sheet-এর headline ঠিক নেই: Category, Que, Options, Ans, Definition লাগবে');
  return c;
}
function find_(sh,c,key){
  var n=sh.getLastRow();if(n<2)return -1;
  var v=sh.getRange(2,1,n-1,sh.getLastColumn()).getValues();
  for(var i=0;i<v.length;i++){if(norm_(v[i][c.cat])===norm_(key.cat)&&norm_(v[i][c.q])===norm_(key.q))return i+2;}
  return -1;
}
function apply_(op){
  var sh=sh_(),c=cols_(sh),r;
  if(op.t==='del'){r=find_(sh,c,op.key);if(r<0)return 'missing';sh.deleteRow(r);return 'deleted';}
  var row=op.row;r=-1;
  if(op.key)r=find_(sh,c,op.key);
  if(r<0)r=find_(sh,c,{cat:row.cat,q:row.q});
  var state='updated';
  if(r<0){r=sh.getLastRow()+1;state='added';}
  function set(col,val){if(col<0)return;var cell=sh.getRange(r,col+1);cell.setNumberFormat('@');cell.setValue(val);}
  set(c.cat,row.cat);set(c.q,row.q);set(c.opts,row.opts.join(' | '));set(c.ans,String.fromCharCode(65+row.ans));set(c.exp,row.exp||'');
  return state;
}
function doPost(e){
  var out;
  try{
    var d=JSON.parse(e.postData.contents);
    if(d.token!==TOKEN)throw new Error('secret code মেলেনি');
    var lock=LockService.getScriptLock();lock.waitLock(20000);
    try{out={ok:true,results:(d.ops||[]).map(apply_)};}finally{lock.releaseLock();}
  }catch(err){out={ok:false,error:String(err)};}
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}`;
