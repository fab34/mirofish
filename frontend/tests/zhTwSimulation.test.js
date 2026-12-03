import assert from 'node:assert/strict'
import {test} from 'node:test'
import {roleTypeLabel, stageLabel, stanceLabel, legacyText} from '../src/utils/zhTwSimulation.js'
test('localizes saved role values without changing their machine keys',()=>{
  assert.equal(stanceLabel('SUPPORTIVE'),'支持')
  assert.equal(stanceLabel('neutral'),'未明確表態')
  assert.equal(stanceLabel('opposing'),'反對')
  assert.equal(stanceLabel('observer'),'觀望中')
  assert.equal(roleTypeLabel('RobotDog'),'機器狗')
  assert.equal(roleTypeLabel('Organization'),'組織／場域')
  assert.equal(roleTypeLabel('NewUnknownRole'),'其他角色類型')
  assert.equal(stageLabel('generating_profiles'),'建立模擬受眾')
  assert.equal(legacyText('Untranslated archived introduction', '舊版內容'), '舊版內容')
})
