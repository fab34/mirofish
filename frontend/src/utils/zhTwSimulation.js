const normalize = v => String(v || '').trim().toLowerCase()
const stances = {
  supportive:'支持', support:'支持', opposing:'反對', opposed:'反對', negative:'反對',
  neutral:'未明確表態', observer:'觀望中', mixed:'看法不一', undecided:'尚未決定'
}
const types = {
 researchparticipant:'模擬受眾', robotdog:'機器狗', organization:'組織／場域', company:'企業',
 passerby:'路人', person:'人物', venue:'場地', location:'地點', place:'地點', brand:'品牌',
 product:'產品', object:'物件', student:'學生', visitor:'訪客', customer:'顧客',
 member:'會員', commuter:'通勤族', localresident:'在地居民', staff:'工作人員',
 event:'活動', official:'官方人員', journalist:'記者', expert:'專家', community:'社群'
}
export const stanceLabel = v => stances[normalize(v)] || (/\p{Script=Han}/u.test(v || '') ? v : '未明確表態')
export const roleTypeLabel = v => types[normalize(v).replace(/[ _-]/g,'')] || (/\p{Script=Han}/u.test(v || '') ? v : '其他角色類型')
export const stageLabel = v => ({reading:'讀取素材',generating_profiles:'建立模擬受眾',generating_config:'產生模擬設定',copying_scripts:'準備執行環境'})[v] || '準備中'
export const legacyText = (value, fallback) => /\p{Script=Han}/u.test(value || '') ? value : fallback
