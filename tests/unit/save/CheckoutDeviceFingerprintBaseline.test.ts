import {it,expect} from "vitest";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {withPreparedFoodConfig} from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import {computeConfigFingerprint} from "../../../assets/scripts/application/save/ConfigFingerprint";
it("retains byte-identical legacy and food fingerprints",()=>{expect(computeConfigFingerprint(config)).toBe("fnv1a64:3dbda67532844d35");expect(computeConfigFingerprint(withPreparedFoodConfig(config))).toBe("fnv1a64:6b783a86b6a2ac0b");});

import {withEquipmentGrowthConfig} from "../../../assets/scripts/domain/config/ConfigValidator";
it("applies 043B only in v16 and strictly fingerprints actual rules",()=>{
 const food=withPreparedFoodConfig(config),modern=withEquipmentGrowthConfig(food);
 expect(config.getCustomerSpawnRules()).toMatchObject({checkIntervalMinutes:15,spawnProbabilityBps:7000,maxActiveCustomers:6});
 expect(food.getCustomerSpawnRules()).toEqual(config.getCustomerSpawnRules());
 expect(modern.getCustomerSpawnRules()).toEqual({...food.getCustomerSpawnRules(),checkIntervalMinutes:20,spawnProbabilityBps:6500,maxActiveCustomers:3});
 expect(computeConfigFingerprint(modern)).not.toBe(computeConfigFingerprint(food));
 expect(withEquipmentGrowthConfig(modern)).toBe(modern);
});
