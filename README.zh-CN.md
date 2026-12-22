# Eteru-ThreeJS-VFX · Cocos2d-JS 3.16 导出（中文）

> 本项目在 Eteru-ThreeJS-VFX 中新增了经典 **Cocos2d-JS 3.16** 的 SpriteFrame 导出目标。  
> 完整项目介绍见 [English README](README.md)，英文接入文档见 [docs/STUDIO.md](docs/STUDIO.md#use-in-cocos2d-js-316)。

## 适用范围

- **Cocos2d-JS 3.16 / Cocos2d-JS 3.x**，使用 `cc.*` API。
- **native（iOS、Android、桌面 JSB）** 和 Web（WebGL、Canvas）都可以使用。
- **不是 Cocos Creator 3.x**：不使用 `cc.assetManager`、`.effect` 或 TypeScript 组件。
- 导出结果是已经烘焙好的 2D 序列帧图集，不会重建原来的 Three.js 粒子、灯光、风场或镜头。

## 新增了什么

编辑器中的导出目标：

**VFX → Export → Engine shaders → Cocos2d-JS 3.16 · SpriteFrame**

也可以通过 API 或 MCP 使用目标名 `cocos`；`all-engines` 会一并包含 Cocos 文件。

每次导出会得到：

| ZIP 文件 | 说明 |
| --- | --- |
| `atlas.png` | 带 2px gutter 的 RGBA 图集 |
| `Cocos/effect.plist` | Cocos SpriteFrame XML 清单 |
| `Cocos/EteruFlipbook.js` | 继承 `cc.Node` 的 SpriteFrame 播放器 |
| `Cocos/README.md` | 英文使用说明 |
| `Cocos/README.zh-CN.md` | 中文使用说明 |
| `effect.json` / `project.json` | 导出清单和可重新打开的工程设置 |

播放器不依赖自定义 shader，直接使用 `cc.SpriteFrame`，因此也避开了旧版引擎对 WebGL2 shader 的依赖。每个效果会生成独立的 SpriteFrame 名称，避免多个效果共用全局帧缓存时冲突。

## 在编辑器里导出

1. 打开一个 VFX 预设或 Creative 文档。
2. 选择 **Export → Engine shaders**。
3. 把 **Engine** 设为 **Cocos2d-JS 3.16 · SpriteFrame**；如果要一次拿到所有引擎文件，可以选 **All engines**。
4. 选择网格（例如 8 × 8）和图块大小（例如 384px）。引擎导出默认使用固定视角。
5. 导出 ZIP 并解压。

> `Blend frames` 只影响 shader 目标；Cocos SpriteFrame 播放器始终是逐帧步进，不做相邻帧混合。

## native 接入

将导出的文件放到 Cocos2d-JS 项目里：

| ZIP 文件 | 放入项目 |
| --- | --- |
| `atlas.png` | `res/atlas.png` |
| `Cocos/effect.plist` | `res/Cocos/effect.plist` |
| `Cocos/EteruFlipbook.js` | `src/EteruFlipbook.js` |

在 `project.json` 的 `jsList` 中加入 `"src/EteruFlipbook.js"`，并确保它在你的场景脚本之前加载。native 打包时还要确认 `res/atlas.png` 和 `res/Cocos/effect.plist` 被包含进了 iOS / Android 资源包。

最简单的方式是让播放器自己加载并注册资源：

```js
cc.EteruFlipbook.load({}, function (error, fx) {
    if (error) {
        cc.log(error);
        return;
    }

    fx.setPosition(cc.winSize.width / 2, cc.winSize.height / 2);
    layer.addChild(fx);
});
```

默认路径是 `res/Cocos/effect.plist` 和 `res/atlas.png`，对应 Cocos2d-JS 3.16 native 模板和通用 Web 模板的 `res/` 目录约定（此时 `cc.loader.resPath` 为空）。

### 如果项目设置了 resPath

不要重复 `res/` 前缀，传入相对于 `cc.loader.resPath` 的路径即可：

```js
cc.EteruFlipbook.load({
    plist: "Cocos/effect.plist",
    atlas: "atlas.png"
}, callback);
```

例如项目里已经有：

```js
cc.loader.resPath = "res";
```

就使用上面的相对路径。

### 已经使用 preload 的项目

如果项目通过 `cc.LoaderScene.preload` 管理资源，把两个资源加入 `g_resources`：

```js
var g_resources = [
    "res/atlas.png",
    "res/Cocos/effect.plist"
];
```

预加载完成后：

```js
cc.spriteFrameCache.addSpriteFrames("res/Cocos/effect.plist", "res/atlas.png");
var fx = new cc.EteruFlipbook();
layer.addChild(fx);
```

播放器同时兼容 Web 端的 `cc.spriteFrameCache`（`addSpriteFrames` / `getSpriteFrame`）和 JSB 的 `cc.SpriteFrameCache`（`addSpriteFramesWithFile` / `getSpriteFrameByName`）方法名。没有手动设置 `cc.loader.resPath` 的 native 项目可以直接使用默认路径。

## 播放 API

`EteruFlipbook` 是一个 `cc.Node`，`fx.sprite` 是内部的 `cc.Sprite` 子节点：

| 方法或属性 | 作用 |
| --- | --- |
| `cc.EteruFlipbook.load(options, callback)` | 加载 plist / PNG，注册 SpriteFrame 并创建节点 |
| `new cc.EteruFlipbook(options)` | 在资源已经加载并注册后直接创建 |
| `fx.play()` / `fx.pause()` / `fx.restart()` | 播放、暂停、从头重播 |
| `fx.seek(seconds)` | 跳到指定时间；循环模式会取模，单次模式会夹在首尾 |
| `fx.setSpeed(scale)` | 设置播放速度倍率 |
| `fx.setLoop(boolean)` | 切换循环 / 单次播放 |
| `fx.getTime()` / `fx.getDuration()` | 当前时间 / 单次时长（秒） |
| `fx.getFrameIndex()` / `fx.getFrameCount()` | 当前帧序号 / 总帧数 |
| `fx.isPlaying()` | 是否正在播放 |

`load` 的常用选项：

```js
cc.EteruFlipbook.load({
    plist: "res/Cocos/effect.plist",
    atlas: "res/atlas.png",
    loop: true,
    speed: 1,
    playing: true
}, callback);
```

不传的选项使用导出时生成的默认值，包括帧时长、帧名列表和循环设置。每个节点维护自己的时钟，因此同一个场景中的多个特效可以独立播放。特效结束后调用 `fx.removeFromParent()` 移除节点。

## 帧时序

- 循环模式：根据 `t / duration * frames` 选择帧，`seek(duration)` 会回到第一帧。
- 单次模式：根据 `t / duration * (frames - 1)` 选择帧，到结尾后停在最后一帧。
- 这套时序和导出的 shader 目标一致。
- Cocos 播放器是离散帧播放，**不支持相邻帧之间的 alpha/颜色插值**；这是为了兼容旧引擎和 WebGL1 的 SpriteFrame 路径。

## 纹理、alpha 与 gutter

- 导出的图集是 **straight alpha**。Cocos2d-JS 3.16 的 WebGL 纹理加载会在上传时预乘 alpha，所以不要自己再把 PNG 预乘一遍。
- `.plist` 中每个 SpriteFrame 只覆盖图块内部的 `size - 4` 像素区域，2px gutter 不会显示出来。但 gutter 仍用于图块边缘的线性过滤，不要裁剪 atlas 或绕过 plist 自行切图。
- 保持图集的原始分辨率和方向：帧从左上角开始，从左到右、从上到下排列。
- 如果项目使用 Canvas 渲染，播放器仍然使用同一套 SpriteFrame 逻辑。

## 当前验证状态

以下结果来自本分支在 2026-12-22 的本地验证：

| 项目 | 结果 |
| --- | --- |
| `npm test` | 1161 通过，12 跳过，0 失败 |
| `npm run i18n:check` | 通过（16 种语言） |
| `npm run build` | 通过 |
| 官方 Cocos2d-JS v3.16 HTML5 引擎，WebGL | 通过：加载、自动切帧、2px 内缩帧区域 |
| 官方 Cocos2d-JS v3.16 HTML5 引擎，Canvas | 通过：加载、自动切帧 |
| iOS / Android native 真机 | **尚未验证** |

JSB 的 `cc.SpriteFrameCache`、`cc.loader.load`、`cc.loader.resPath` 行为已对照 Cocos2d-JS 3.16 native 源码检查；但还没有在真实 iOS / Android 工程里打包运行。在提正式 PR 之前，建议至少完成下面的 native 清单。

### native 手动测试清单

1. 用目标工程打包，确认 `res/atlas.png` 和 `res/Cocos/effect.plist` 确实进入安装包。
2. 启动场景，确认 `cc.EteruFlipbook.load` 没有报错，节点可见。
3. 等待 1～2 秒，确认帧号推进，显示的内容随导出动画变化。
4. 验证循环模式的最后一帧到第一帧衔接，以及单次模式结束后停留在最后一帧。
5. 验证 `pause()`、`play()`、`restart()`、`seek(seconds)` 和 `setSpeed(2)`。
6. 检查透明边缘是否干净，图块边缘是否没有相邻帧渗色。
7. 移除节点后确认不再继续更新。

本地复跑自动化测试：

```bash
npm ci
npm test
npm run i18n:check
npm run build
```

## 常见问题

### 报错 `missing SpriteFrame`

plist 还没加载，或 plist / PNG 的路径与 `cc.loader.resPath` 不匹配。使用 `cc.EteruFlipbook.load({}, callback)` 自动加载，或先 preload 再调用 `cc.spriteFrameCache.addSpriteFrames(...)`。

### 图片或 plist 404 / 找不到

native 下确认文件被打进了安装包的 `res/` 目录；同时检查项目是否设置了 `cc.loader.resPath`。默认路径已经带 `res/`，如果项目设置了 resPath，应按上面的方式传入相对路径。

### 节点不播放

把节点加入正在运行的场景（它通过 `scheduleUpdate()` 接收每帧更新），并确认没有调用 `pause()`，或 `playing: false`。如果只需要手动控制时间，可以调用 `seek(time)`。

### 边缘出现相邻帧的颜色

不要修改导出的 plist，也不要把图集缩放到非整数尺寸。SpriteFrame 的矩形需要保留 2px 内缩，以避开 gutter 中显示的像素。

### 为什么选择 Cocos 后 Blend frames 没有效果？

这个目标是 SpriteFrame 逐帧播放，不执行 shader 的帧间插值。需要时间插值时请使用 shader 目标（例如 Godot 4 / Unity URP / Bevy）。

### 可以给 Cocos Creator 用吗？

不可以。这个目标针对经典 Cocos2d-JS 3.x 的 `cc.*` API。Cocos Creator 3.x 使用不同的资源管理和组件系统，需要另外实现。

## 相关文件

- [Cocos 导出实现](src/export/ports/cocos.js)
- [Cocos 导出测试](tests/cocos-export.test.mjs)
- [英文引擎接入文档](docs/STUDIO.md#use-in-cocos2d-js-316)
- [MCP 导出说明](docs/MCP.md#export-targets)
- [变更记录](CHANGELOG.md)

代码与文档由 SunneV 的原项目扩展，许可证见 [LICENSE](LICENSE)。
