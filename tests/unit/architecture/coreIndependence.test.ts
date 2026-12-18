import { readFileSync, readdirSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function collectTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = resolve(directory, entry.name);
    return entry.isDirectory() ? collectTypeScriptFiles(fullPath) : entry.name.endsWith(".ts") ? [fullPath] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

describe("T20 核心 domain/application 与引擎及平台隔离", () => {
  it("核心模块只使用相对模块导入，不引用 cc、wx、DOM 或 Node API", () => {
    const files = [
      ...collectTypeScriptFiles(resolve(repositoryRoot, "assets/scripts/domain")),
      ...collectTypeScriptFiles(resolve(repositoryRoot, "assets/scripts/application")),
    ];
    expect(files.length).toBeGreaterThanOrEqual(7);

    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const code = stripComments(source);
      const moduleSpecifiers = [...code.matchAll(/(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g)].map(
        (match) => match[1],
      );
      for (const specifier of moduleSpecifiers) {
        expect(specifier, `${relative(repositoryRoot, file)} imports ${specifier}`).toMatch(/^\.\.?\//);
      }
      expect(code, relative(repositoryRoot, file)).not.toMatch(
        /\bMath\.random\b|\bDate\.now\b|\bnew Date\b|\bwindow\b|\bdocument\b|\blocalStorage\b|\bwx\b|\bprocess\b|\brequire\s*\(/,
      );
    }
  });

  it("平台组件只位于 presentation/bootstrap；核心目录中不出现平台入口", () => {
    const platformFiles = [
      "assets/scripts/presentation/debug/ClockDebugView.ts",
      "assets/scripts/presentation/input/KeyboardInput.ts",
      "assets/scripts/presentation/input/VirtualJoystick.ts",
      "assets/scripts/presentation/input/VirtualInteractButton.ts",
      "assets/scripts/presentation/world/WorldView.ts",
      "assets/scripts/presentation/world/SceneTransitionController.ts",
      "assets/scripts/bootstrap/GameBootstrap.ts",
    ];
    for (const relativeFile of platformFiles) {
      const code = stripComments(readFileSync(resolve(repositoryRoot, relativeFile), "utf8"));
      expect(code, relativeFile).toMatch(/from\s+["']cc["']/);
    }
  });
});
