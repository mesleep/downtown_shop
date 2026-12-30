import {it,expect} from "vitest";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {withPreparedFoodConfig} from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import {computeConfigFingerprint} from "../../../assets/scripts/application/save/ConfigFingerprint";
it("retains byte-identical legacy and food fingerprints",()=>{expect(computeConfigFingerprint(config)).toBe("fnv1a64:3dbda67532844d35");expect(computeConfigFingerprint(withPreparedFoodConfig(config))).toBe("fnv1a64:6b783a86b6a2ac0b");});
