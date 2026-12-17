import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type DocumentRecord = {
  source: string;
  destination: string;
  sourceSha256: string;
  repositorySha256: string;
};

type InitializationManifest = {
  taskId: string;
  documents: DocumentRecord[];
  requiredFiles: string[];
  expectedPinnedDevDependencies: Record<string, string>;
  roadmapStatuses: Record<string, string>;
};

type PackageManifest = {
  private?: boolean;
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

type CoreTsConfig = {
  extends?: string;
  compilerOptions?: {
    strict?: boolean;
    types?: string[];
    noEmit?: boolean;
  };
  include?: string[];
};

type Lockfile = {
  lockfileVersion?: number;
  packages?: Record<string, { devDependencies?: Record<string, string> }>;
};

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function readText(relativePath: string): string {
  return readFileSync(resolve(repositoryRoot, relativePath), "utf8");
}

function readJson<T>(relativePath: string): T {
  return JSON.parse(readText(relativePath)) as T;
}

function sha256(relativePath: string): string {
  return createHash("sha256").update(readFileSync(resolve(repositoryRoot, relativePath))).digest("hex");
}

function walkFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === ".git" || entry.name === "node_modules") {
      return [];
    }

    const fullPath = resolve(directory, entry.name);
    return entry.isDirectory() ? walkFiles(fullPath) : [fullPath];
  });
}

const manifest = readJson<InitializationManifest>("tests/fixtures/initialization-manifest.json");
const packageManifest = readJson<PackageManifest>("package.json");
const coreTsConfig = readJson<CoreTsConfig>("tsconfig.core.json");

describe("TASK-001A 工程基线", () => {
  it("将 AGENTS.md 放在根目录，并按清单保存其余基础文档", () => {
    expect(existsSync(resolve(repositoryRoot, "docs/AGENTS.md"))).toBe(false);

    for (const document of manifest.documents) {
      expect(existsSync(resolve(repositoryRoot, document.destination)), document.destination).toBe(true);
    }
  });

  it("文档摘要与初始化记录一致，ROADMAP 只保留允许的状态更新", () => {
    for (const document of manifest.documents) {
      expect(sha256(document.destination), document.destination).toBe(document.repositorySha256);

      if (document.source === "ROADMAP.md") {
        expect(document.repositorySha256).not.toBe(document.sourceSha256);
      } else {
        expect(document.repositorySha256, document.destination).toBe(document.sourceSha256);
      }
    }
  });

  it("ROADMAP 中的任务状态如实反映验收结果与后续推进", () => {
    const roadmapLines = readText("docs/ROADMAP.md").split(/\r?\n/);

    for (const [taskId, expectedStatus] of Object.entries(manifest.roadmapStatuses)) {
      const row = roadmapLines.find((line) => line.startsWith(`| ${taskId} |`));
      expect(row, `${taskId} 行存在`).toBeDefined();

      const actualStatus = row?.split("|").at(-2)?.trim() ?? "";
      expect(actualStatus.startsWith(expectedStatus), `${taskId}: ${actualStatus}`).toBe(true);
    }
  });

  it("必需的说明、决策、任务记录和工具链文件全部存在", () => {
    for (const requiredFile of manifest.requiredFiles) {
      expect(existsSync(resolve(repositoryRoot, requiredFile)), requiredFile).toBe(true);
    }
  });

  it("不把猜测的 Cocos 工程或序列化文件伪装成引擎产物", () => {
    for (const reservedEnginePath of ["assets", "settings", "tsconfig.json"]) {
      expect(existsSync(resolve(repositoryRoot, reservedEnginePath)), reservedEnginePath).toBe(false);
    }

    const repositoryFiles = walkFiles(repositoryRoot).map((file) =>
      relative(repositoryRoot, file).replaceAll("\\", "/"),
    );
    const engineSerializationFiles = repositoryFiles.filter((file) =>
      /\.(?:meta|scene|prefab|fire)$/i.test(file),
    );

    expect(engineSerializationFiles).toEqual([]);
  });

  it("独立工具链只锁定验证过的精确版本，锁文件与清单一致", () => {
    expect(packageManifest.private).toBe(true);
    expect(packageManifest.devDependencies).toEqual(manifest.expectedPinnedDevDependencies);
    expect(packageManifest.scripts).toEqual({
      "test:core": "vitest run --config vitest.config.ts",
      "test:core:watch": "vitest --config vitest.config.ts",
      "typecheck:core": "tsc -p tsconfig.core.json --noEmit",
    });

    const lockfile = readJson<Lockfile>("package-lock.json");
    expect(lockfile.lockfileVersion).toBe(3);
    expect(lockfile.packages?.[""]?.devDependencies).toEqual(manifest.expectedPinnedDevDependencies);
  });

  it("核心 tsconfig 独立于尚未生成的 Cocos 根配置并启用严格检查", () => {
    expect(coreTsConfig.extends).toBeUndefined();
    expect(coreTsConfig.compilerOptions?.strict).toBe(true);
    expect(coreTsConfig.compilerOptions?.types).toEqual(["node"]);
    expect(coreTsConfig.compilerOptions?.noEmit).toBe(true);
    expect(coreTsConfig.include).toContain("tests/**/*.ts");
  });

  it("忽略规则覆盖缓存和机密文件，同时保留真实引擎资源与 .meta", () => {
    const ignoreRules = readText(".gitignore")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));

    for (const requiredRule of ["node_modules/", "/library/", "/temp/", "/build/", "*.log", ".env"]) {
      expect(ignoreRules, requiredRule).toContain(requiredRule);
    }

    expect(ignoreRules.filter((rule) => rule.includes("meta"))).toEqual([]);
    expect(ignoreRules.some((rule) => /^\/?assets\/?$/.test(rule))).toBe(false);
    expect(ignoreRules.some((rule) => /^\/?settings\/?$/.test(rule))).toBe(false);
  });
});
