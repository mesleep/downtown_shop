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
  uuid?: string;
  creator?: {
    version?: string;
  };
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

describe("town-shop 工程基线（TASK-001A 初始化，TASK-001B 接入后）", () => {
  it("将 AGENTS.md 放在根目录，并按清单保存其余基础文档", () => {
    expect(existsSync(resolve(repositoryRoot, "docs/AGENTS.md"))).toBe(false);

    for (const document of manifest.documents) {
      expect(existsSync(resolve(repositoryRoot, document.destination)), document.destination).toBe(true);
    }
  });

  it("文档摘要与初始化记录一致，批准的架构/路线/契约/设计基线可随任务演进", () => {
    // TASK-006A 架构师正式授权 V0.1 试玩复盘后同步 AGENTS/GDD/MVP 长期设计基线；
    // 源稿哈希不覆盖，manifest.repositorySha256 记录真实演进，逐份校验当前文件。
    const evolvingDocuments = new Set(["ARCHITECTURE.md", "ROADMAP.md", "DATA_SCHEMA.md", "AGENTS.md", "GDD.md", "MVP.md"]);
    for (const document of manifest.documents) {
      expect(sha256(document.destination), document.destination).toBe(document.repositorySha256);

      if (evolvingDocuments.has(document.source)) {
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

  it("接入真实 Cocos Creator 3.8.8 配置，并保持资源与 .meta 成对", () => {
    expect(packageManifest.uuid).toBe("47a57cca-5f15-45e1-9806-e58969e75617");
    expect(packageManifest.creator?.version).toBe("3.8.8");
    expect(readText("tsconfig.json")).toMatch(/"extends"\s*:\s*"\.\/temp\/tsconfig\.cocos\.json"/);
    expect(readJson<{ __version__?: string }>("settings/v2/packages/engine.json").__version__).toBe(
      "1.0.12",
    );

    const repositoryFiles = walkFiles(repositoryRoot).map((file) =>
      relative(repositoryRoot, file).replaceAll("\\", "/"),
    );
    for (const metaFile of repositoryFiles.filter((file) => file.endsWith(".meta"))) {
      expect(existsSync(resolve(repositoryRoot, metaFile.slice(0, -5))), `${metaFile} 的资源存在`).toBe(
        true,
      );
    }

    for (const assetFile of repositoryFiles.filter((file) => /\.(?:scene|prefab)$/i.test(file))) {
      expect(repositoryFiles, `${assetFile} 有相邻 .meta`).toContain(`${assetFile}.meta`);
    }
  });

  it("真实 Editor 场景将标题放在 Canvas 子节点，并挂载唯一启动组件", () => {
    type SceneReference = { __id__?: number };
    type SceneEntry = {
      __type__?: string;
      __id__?: number;
      _name?: string;
      _string?: string;
      node?: SceneReference;
      _parent?: SceneReference;
      _children?: SceneReference[];
      _components?: SceneReference[];
    };
    const scene = readJson<SceneEntry[]>("assets/scene.scene");
    const canvasIndex = scene.findIndex((entry) => entry.__type__ === "cc.Node" && entry._name === "Canvas");
    expect(canvasIndex).toBeGreaterThanOrEqual(0);
    const canvas = scene[canvasIndex];
    expect(canvas).toBeDefined();

    const componentIds = new Set((canvas?._components ?? []).map((reference) => reference.__id__));
    const canvasComponents = scene.filter((entry, index) => componentIds.has(entry.__id__ ?? index));
    expect(canvasComponents.some((entry) => entry.__type__ === "cc.Label")).toBe(false);
    expect(
      canvasComponents.some(
        (entry) => typeof entry.__type__ === "string" && !entry.__type__.startsWith("cc."),
      ),
    ).toBe(true);

    const labels = scene.filter((entry) => entry.__type__ === "cc.Label");
    expect(labels).toHaveLength(1);
    const label = labels[0];
    expect(label?._string).toBe("小城有间店");
    const titleIndex = label?.node?.__id__;
    expect(titleIndex).not.toBe(canvasIndex);
    expect(titleIndex).toBeDefined();
    const titleNode = titleIndex === undefined ? undefined : scene[titleIndex];
    expect(titleNode?._name).toBe("TitleLabel");
    expect(titleNode?._parent?.__id__).toBe(canvasIndex);
    expect((canvas?._children ?? []).some((reference) => reference.__id__ === titleIndex)).toBe(true);
  });

  it("独立工具链只锁定验证过的精确版本，锁文件与清单一致", () => {
    expect(packageManifest.private).toBe(true);
    expect(packageManifest.devDependencies).toEqual(manifest.expectedPinnedDevDependencies);
    expect(packageManifest.scripts).toEqual({
      "event-studio": "node tools/event-studio/serve.mjs",
      "test:core": "vitest run --config vitest.config.ts",
      "test:core:watch": "vitest --config vitest.config.ts",
      "typecheck:core": "tsc -p tsconfig.core.json --noEmit",
      "validate:content": "vitest run --config vitest.config.ts tests/unit/config/contentFiles.test.ts",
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
