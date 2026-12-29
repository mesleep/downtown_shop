import { expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateStories, restoreHistory } from "../../../assets/scripts/application/events/CharacterStory";
import { readFileSync } from "node:fs";
const sample: unknown = JSON.parse(readFileSync("assets/resources/events/character_stories.json","utf8"));
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeBy, SAVE_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";

const pack = validateStories(sample);
it.each([0,1])("runs choice %i with the business clock and survives saves", choice => {
  const game = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
  const next = (r: GameRuntime, meeting: number) => r.worldEvents.nextConversation(pack,
    r.employeeAutomation.getHistory(), "scene_shop", "employee_young_clerk", true, meeting);
  expect(next(game,480)).toBeUndefined();
  advanceSaveRuntimeBy(game,5);
  const scene = next(game,480)!;
  const option = scene.options[choice]!;
  game.employeeAutomation.answer(scene,option);
  expect(() => game.employeeAutomation.answer(scene,option)).toThrow();
  const save = game.exportSaveSnapshot({ savedAt:"2026-12-29T12:00:00.000Z", saveId:"story-save-roundtrip-001", uiSequences:SAVE_UI_SEQUENCES });
  const resumed = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(save)),PRODUCTION_GAME_CONFIG);
  expect(resumed.employeeAutomation.getTrust()).toBe(option.trust);
  expect(Boolean(resumed.checkoutService.getOperatorId())).toBe(choice===1);
  advanceSaveRuntimeBy(resumed,29);
  expect(next(resumed,514)).toBeUndefined();
  advanceSaveRuntimeBy(resumed,1);
  expect(resumed.checkoutService.getOperatorId()).toBe("employee_young_clerk");
  expect(next(resumed,480)).toBeUndefined();
  const follow = next(resumed,515)!;
  expect(follow.after).toBe(scene.id+"."+option.id);
  resumed.employeeAutomation.answer(follow,follow.options[0]!);
  advanceSaveRuntimeBy(resumed,1440);
  expect(next(resumed,1955)).toBeUndefined();
});
it("rejects unsafe data and accepts a legacy history", () => {
  const first = pack.scenes[0]!;
  for(const patch of [{script:"x"},{text:"<b>"},{actor:"unknown"},{after:"missing.choice"},
    {options:[{...first.options[0],leave:999}]}]) {
    expect(()=>validateStories({version:1,scenes:[{...first,...patch}]})).toThrow();
  }
  expect(restoreHistory(undefined,480)).toEqual([]);
  expect(()=>restoreHistory([{scene:"a",reply:"b",at:481,leave:0,trust:1}],480)).toThrow();
});
