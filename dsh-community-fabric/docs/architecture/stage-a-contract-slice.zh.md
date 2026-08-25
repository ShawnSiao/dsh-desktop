# Fabric Stage A 契约切片

[English](stage-a-contract-slice.md) | 中文

状态：维护者审查提案。本文定义 Stage A 可开始实现前的最小切片，不发布 schema、runtime、SDK、Adapter、兼容结果或可加载插件。

## 1. 问题

架构文档已经列出 Stage A 的组成部分，但所有权和验收边界分散在 RFC 0001 与兼容层 Draft 中。直接根据这些描述开始实现，会把多项不兼容选择留给最先合入的参考代码，最终由实现反向决定标准。

因此，Stage A 在出现可执行文件前需要一个可独立审查的契约切片。该切片必须明确产物、确定性行为、失败码、fixture、生成漂移检查和停止条件，同时保留 Draft 边界。

## 2. 范围决定

Stage A 只处理静态、无副作用的工作。它可以解析有界的本地 JSON、使用内置 schema 校验、检查已经解析完成的本地包目录、协商已声明的 capability 版本，并生成确定的 JSON 结果。它不能：

- 导入或执行插件 entrypoint；
- 运行 package lifecycle script 或安装依赖；
- 从网络获取 schema、registry 或 policy；
- 授予权限或声称实现了沙箱强制；
- 导入 DSH、Cordis、Desktop 或 Adapter package；
- 在 schema 与参考实现边界通过审查前创建 Fabric package entrypoint。

授权、激活、生命周期 ownership、事件和真实 DSH Adapter 从 Stage B 或更晚阶段开始。

## 3. 精确产物清单

第一个实现 PR 只能增加下列规范产物。所有路径均相对于 `dsh-community-fabric/`。

| 类别 | 精确路径 | 作用 |
| --- | --- | --- |
| 插件 manifest | `schema/v0.1/dsh-plugin.schema.json` | 校验 package 根目录中的 `dsh-plugin.json`。 |
| Host Descriptor | `schema/v0.1/host-descriptor.schema.json` | 描述一个 Host integration 静态支持的 API 与 capability。 |
| Capability Registry | `schema/v0.1/capability-registry.schema.json` | 校验内置的规范 capability registry。 |
| Event Registry | `schema/v0.1/event-registry.schema.json` | 保留 registry 结构，但不在 Stage A 启用事件交付。 |
| 协商结果 | `schema/v0.1/negotiation-result.schema.json` | 校验确定性的兼容结果。 |
| Capability 数据 | `registry/v0.1/capabilities.json` | 只包含已经批准进入实验性 v0.1 的契约。 |
| Event 数据 | `registry/v0.1/events.json` | 在不可修改事件契约通过前保持为空。 |
| 失败码 | `registry/v0.1/negotiation-reasons.json` | 定义稳定机器码和默认英文诊断。 |
| 生成类型 | `contract/generated/v0.1/*.ts` | 从 schema 生成的 TypeScript 类型，不允许手工编辑。 |
| Fixture | `fixtures/stage-a/{valid,invalid,negotiation,packages}/**` | 固定结构与行为样例。 |
| 纯实现 | `src/stage-a/{validate,negotiate,inspect-package}.ts` | 不依赖 Host、DSH、Cordis、Electron 或网络。 |
| Headless 测试 | `tests/stage-a/*.spec.ts` | 运行校验、fixture、协商和包检查矩阵。 |

该清单暂不授权创建这些文件。它用于阻止后续审查把 Stage A 暗中扩大为 Broker、loader 或 SDK。

## 4. Schema 与版本规则

### 4.1 规范标识符

每个 schema 都具有不可变的规范 `$id`。本切片固定下列后缀：

```text
/schema/v0.1/dsh-plugin.schema.json
/schema/v0.1/host-descriptor.schema.json
/schema/v0.1/capability-registry.schema.json
/schema/v0.1/event-registry.schema.json
/schema/v0.1/negotiation-result.schema.json
```

治理规则必须在实现前选定社区拥有的 HTTPS origin。Fixture 和 validator 不得使用 `example.invalid`、个人域名、仓库 raw URL 或可变分支 URL 作为规范标识符。

Validator 只识别内置标识符。未知 `$schema` 在本地失败，不能触发网络请求。

### 4.2 独立版本轴

- `version` 表示插件或 Host 产品的 SemVer 版本。
- `$schema` 选择精确的文档结构和校验规则。
- `manifestVersion` 或 `descriptorVersion` 如果保留，必须与 `$schema` 选定的版本相同，不能独立参与协商。
- `apiVersion` 是插件申请的 SemVer 范围；`apiVersions` 是 Host Descriptor 实现的精确版本集合。
- Capability 与 event contract 继续使用独立字段。在 RFC 0001 的开放问题 5 得到决定前，Stage A 不能假设它们跟随 API 版本。
- Registry entry 包含不可变 schema hash。Hash 变化需要新 contract 版本或已经批准的 erratum 记录。

所有 SemVer 输入使用同一个库和一套有文档记录的 prerelease 规则。宽松范围、版本强制转换和产品版本比较均被拒绝。

### 4.3 封闭文档

规范对象默认拒绝未知属性。扩展字段只能使用已经审查的 `x-<organization>.*` 命名空间，并且仅能出现在 schema 明确允许的位置。`provides`、`requires.services` 等尚未支持的保留声明必须校验失败，不能作为无效字段原样保留。

Entrypoint 路径使用正斜杠，必须相对于 package 根目录，不能是绝对路径，不能包含父级跳转，也不能通过符号链接解析到被检查 package 之外。

## 5. 纯协商契约

Stage A negotiator 接收 4 个已经通过校验的值：

```text
Plugin manifest
Host Descriptor
Capability Registry
只包含实验性 API 支持集合的 Negotiation options
```

返回值必须符合 `negotiation-result.schema.json`。Negotiator 不读取文件、不查询用户 grant、不实例化 service，也不执行代码。

算法顺序固定：

1. 选择满足插件 `apiVersion` 范围的最高 Host API 版本。
2. 根据内置 registry 解析每个 capability ID。
3. 计算 required capability 范围与 Host 精确实现版本的交集。
4. 缺少 required capability 或版本不兼容时标记为 incompatible。
5. 缺少 optional capability 或版本不兼容时记录为确定性降级。
6. Capability decision 按规范 ID 排序；reason 按 code、capability ID、声明范围排序。

结果只有两种 outcome：

- `compatible`：所有 required capability 均匹配，可以保留 optional 降级项。
- `incompatible`：API 范围或至少一个 required 声明无法满足。

`compatible` 不表示已经授权、激活、实测、安全或获得背书。

## 6. 规范失败码

首个 registry 必须精确定义下列 code：

| Code | 含义 | 对结果的影响 |
| --- | --- | --- |
| `schema.unsupported` | 文档选择了未内置的 schema。 | 校验失败 |
| `schema.invalid` | 文档不符合选定 schema。 | 校验失败 |
| `api.no-match` | Host API 版本均不满足插件范围。 | Incompatible |
| `capability.unknown` | 标准 capability ID 不在内置 registry 中。 | 校验失败 |
| `capability.required-missing` | Host 未实现 required capability。 | Incompatible |
| `capability.required-version-mismatch` | Host 实现版本不满足 required 范围。 | Incompatible |
| `capability.optional-missing` | Host 未实现 optional capability。 | Compatible 降级 |
| `capability.optional-version-mismatch` | Host 实现版本不满足 optional 范围。 | Compatible 降级 |
| `package.manifest-missing` | Package 根目录中缺少 `dsh-plugin.json`。 | 检查失败 |
| `package.manifest-dynamic` | Package 依赖可执行或动态生成的 manifest。 | 检查失败 |
| `package.entrypoint-escape` | Entrypoint 解析到 package 根目录之外。 | 检查失败 |
| `package.entrypoint-missing` | 声明的 entrypoint 不存在。 | 检查失败 |
| `package.forbidden-runtime-dependency` | Fabric entrypoint 依赖 DSH、Cordis、Desktop 或 Adapter runtime package。 | 检查失败 |

面向开发者的诊断文本属于可本地化呈现。测试断言 code 和结构化字段，不断言英文消息文本。

## 7. 最小 fixture 矩阵

每一行都是有名称的已提交 fixture 和一项 headless 断言。

| Fixture | 预期结果 |
| --- | --- |
| `valid/minimal-plugin.json` | 最小 manifest 通过。 |
| `valid/minimal-host.json` | 最小 Host Descriptor 通过。 |
| `invalid/unknown-schema.json` | `schema.unsupported`。 |
| `invalid/dynamic-manifest-package/` | `package.manifest-dynamic`。 |
| `invalid/unknown-standard-capability.json` | `capability.unknown`。 |
| `invalid/reserved-provides.json` | 在 service composition 延后期间被 schema 拒绝。 |
| `invalid/entrypoint-parent-traversal.json` | `package.entrypoint-escape`。 |
| `negotiation/api-no-match.json` | Incompatible，包含 `api.no-match`。 |
| `negotiation/required-missing.json` | Incompatible，包含 `capability.required-missing`。 |
| `negotiation/required-version-mismatch.json` | Incompatible，包含 required 版本不匹配 code。 |
| `negotiation/optional-missing.json` | Compatible，包含一个降级项。 |
| `negotiation/order-independent.json` | 输入顺序变化后产生字节一致的规范结果。 |
| `packages/portable-entrypoint/` | 静态检查通过，且不执行代码。 |
| `packages/forbidden-dsh-import/` | 报告禁止的 runtime dependency。 |

每个 invalid fixture 断言一个主要 reason code，并可断言已排序的次要详情。增加规范规则时，必须在同一变更中增加至少一个 valid 或 invalid fixture。

## 8. Package 检查与 lint 边界

检查对象是已经存在的本地 package 目录。检查器可以读取 `package.json`、`dsh-plugin.json`、声明的 entrypoint、调用方提供的 lockfile metadata 和静态 import 声明，但不能安装、构建、导入或求值该 package。

首批规则如下：

- package 根目录中只有一个 `dsh-plugin.json` 作为权威 manifest；
- manifest 与 entrypoint 在 real-path 解析后都是 package 根目录内的普通文件；
- 声明的 Host entrypoint module format 符合已经接受的 Node.js 边界；
- runtime dependency 和 entrypoint 静态 import 不包含 DSH、Cordis、Desktop、Broker 或 Adapter package；
- 已接受的 v0.1 schema 声明每个 executable face 时，对应 entrypoint 都必须存在；
- 报告未声明的 executable face，不能自行推断并采用；
- package script 可以作为检查证据列出，但不能执行。

Lint 结果只证明受支持 contract 的一致性，不证明受信任 JavaScript 无法在运行时绕过 contract。

## 9. 生成类型漂移检查

JSON Schema 是唯一事实来源。生成的 TypeScript 文件在头部记录 generator version、schema `$id` 和 source hash。

未来的 package script 必须提供：

```text
generate:contracts  根据内置 schema 重新生成 contract/generated/v0.1
check:contracts     在临时目录重新生成并要求字节一致
test:stage-a        在 headless 环境运行所有 fixture 和纯行为测试
```

发现生成文件被手工修改、hash 过期、产物缺失、出现意外产物或排序不确定时，`check:contracts` 必须失败。CI 使用根目录固定的 Yarn 与 Node.js 版本执行生成。Schema、fixture、生成类型和 reason registry 必须在同一审查单元中变更。

## 10. 实施闸门

只有维护者记录下列决定后，才能开始可执行的 Stage A 工作：

1. 社区拥有的规范 schema origin；
2. 插件 ID namespace 所有权与冲突规则；
3. 支持的 Node.js 版本、module format 和 entrypoint loading 边界；
4. 实验性 v0 期间的 capability 版本策略；
5. requirement、permission、subscription 与 contribution 的最终 manifest 层级；
6. 首批 capability registry entry 的最小集合；
7. reason code 与 registry entry 的所有权及变更规则。

第一个实现 PR 只有满足以下条件才能通过验收：

- 第 3 节中属于 Stage A 的所有产物存在，同时没有声明可加载 package entrypoint；
- 所有 schema 使用已经批准的规范 origin，并且完全离线解析；
- 第 7 节的全部 fixture 在 Windows、macOS 和 Linux headless CI 中通过；
- 协商结果确定，且不包含 grant 或 activation 声明；
- Package 检查不执行插件或 package script；
- 生成文件通过字节一致的漂移检查；
- 在正式发布条件另行通过审查前，`dsh-community-fabric` 继续保持 private。

## 11. 审查请求

维护者无需等待实现即可独立审查本切片：

1. Stage A 产物清单是否完整，同时仍保持静态边界？
2. 是否有失败码或 fixture 不足以保证跨工具确定性？
3. 7 项实施闸门分别应当接受、拒绝，还是交给后续 RFC？

已经记录的审查结论是开始 schema 实现的前提。无回复或只合入说明文字，不视为接受尚未决定的治理选项。
