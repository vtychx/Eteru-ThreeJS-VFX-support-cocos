// Cocos2d-JS 3.x consumes sprite sheets through cc.spriteFrameCache. The
// exported plist uses only the inner pixels of each tile as its SpriteFrame
// rect. The extruded gutter is still sampled by the engine's bilinear filter
// at the outside edge, but it never becomes part of the visible sprite.
function escapeXml(value){
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;')
}

function fingerprint(value){
  const text=String(value)
  let hash=2166136261
  for(let i=0;i<text.length;i++){
    hash^=text.charCodeAt(i)
    hash=Math.imul(hash,16777619)
  }
  return (hash>>>0).toString(36)
}

function framePrefix(spec,context){
  if(spec.id!==undefined&&spec.id!==null&&spec.id!=='')return 'eteru_'+spec.id+'_'
  const name=String(context.doc?.name||context.settings?.short||'effect')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'effect'
  // Creative documents have no preset ID. A short content fingerprint keeps
  // their frame names distinct in the process-wide Cocos sprite-frame cache.
  const salt=context.doc??context.settings??spec
  return 'eteru_'+name+'_'+fingerprint(JSON.stringify(salt)).slice(0,6)+'_'
}

function frameNames(spec,context){
  const width=Math.max(3,String(spec.frames-1).length)
  const prefix=framePrefix(spec,context)
  return Array.from({length:spec.frames},(_,i)=>
    prefix+String(i).padStart(width,'0')+'.png')
}

function spriteSheetPlist(spec,names){
  const {columns,rows,size,pad,atlas}=spec
  const side=size-2*pad
  const entries=names.map((name,i)=>{
    const x=i%columns*size+pad
    const y=Math.floor(i/columns)*size+pad
    return `        <key>${escapeXml(name)}</key>
        <dict>
            <key>frame</key>
            <string>{{${x},${y}},{${side},${side}}}</string>
            <key>offset</key>
            <string>{0,0}</string>
            <key>rotated</key>
            <false/>
            <key>sourceColorRect</key>
            <string>{{0,0},{${side},${side}}}</string>
            <key>sourceSize</key>
            <string>{${side},${side}}</string>
        </dict>`
  }).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>frames</key>
    <dict>
${entries}
    </dict>
    <key>metadata</key>
    <dict>
        <key>format</key>
        <integer>2</integer>
        <key>realTextureFileName</key>
        <string>${escapeXml(atlas)}</string>
        <key>size</key>
        <string>{${columns*size},${rows*size}}</string>
        <key>textureFileName</key>
        <string>${escapeXml(atlas)}</string>
    </dict>
</dict>
</plist>
`
}

function player(spec,names){
  const duration=Number(Math.max(.000001,Number(spec.duration)).toFixed(8))
  const frameArray='[\n'+names.map((name,i)=>
    '            '+JSON.stringify(name)+(i===names.length-1?'':',' )).join('\n')+'\n        ]'
  const label=spec.id===undefined||spec.id===null?'Eteru-ThreeJS-VFX':'Eteru-ThreeJS-VFX #'+spec.id
  return `// SPDX-License-Identifier: Apache-2.0
// ${label} · Cocos2d-JS 3.x SpriteFrame flipbook
// The player steps the exported frames; temporal interpolation belongs to
// the shader targets and is intentionally not used by this SpriteFrame path.
(function () {
    'use strict';

    if (typeof cc === 'undefined') {
        throw new Error('EteruFlipbook requires Cocos2d-JS 3.x (cc).');
    }

    var DEFAULTS = {
        plist: 'res/Cocos/effect.plist',
        atlas: 'res/atlas.png',
        loop: ${!!spec.loop},
        duration: ${duration},
        frames: ${frameArray}
    };

    function cache() {
        if (cc.spriteFrameCache) return cc.spriteFrameCache;
        if (cc.SpriteFrameCache && typeof cc.SpriteFrameCache.getInstance === 'function') {
            return cc.SpriteFrameCache.getInstance();
        }
        throw new Error('EteruFlipbook: spriteFrameCache is unavailable.');
    }

    function addFrames(plist, atlas) {
        var frames = cache();
        if (typeof frames.addSpriteFrames === 'function') {
            frames.addSpriteFrames(plist, atlas);
        } else if (typeof frames.addSpriteFramesWithFile === 'function') {
            frames.addSpriteFramesWithFile(plist, atlas);
        } else {
            throw new Error('EteruFlipbook: this Cocos build cannot load a SpriteFrame plist.');
        }
    }

    function getFrame(name) {
        var frames = cache();
        if (typeof frames.getSpriteFrame === 'function') return frames.getSpriteFrame(name);
        if (typeof frames.getSpriteFrameByName === 'function') return frames.getSpriteFrameByName(name);
        return null;
    }

    var EteruFlipbook = cc.Node.extend({
        ctor: function (options) {
            this._super();
            options = options || {};

            this.sprite = null;
            this._eteruTime = 0;
            this._eteruFrameIndex = -1;
            this._eteruSpeed = options.speed === undefined ? 1 : Number(options.speed);
            if (!isFinite(this._eteruSpeed)) {
                throw new Error('EteruFlipbook: speed must be finite.');
            }
            this._eteruPlaying = options.playing !== false;
            this._eteruLoop = options.loop === undefined ? DEFAULTS.loop : !!options.loop;
            this._eteruDuration = options.duration === undefined ?
                DEFAULTS.duration : Number(options.duration);
            if (!isFinite(this._eteruDuration) || this._eteruDuration <= 0) {
                throw new Error('EteruFlipbook: duration must be greater than zero.');
            }
            this._eteruNames = options.frames || DEFAULTS.frames;
            if (!this._eteruNames || !this._eteruNames.length) {
                throw new Error('EteruFlipbook: frames must contain at least one SpriteFrame name.');
            }

            this._eteruPlist = options.plist || DEFAULTS.plist;
            this._eteruAtlas = options.atlas || DEFAULTS.atlas;
            this._eteruFrames = this._eteruResolveFrames();

            this.sprite = new cc.Sprite(this._eteruFrames[0]);
            this.addChild(this.sprite);
            this._eteruApplyTime();
            this.scheduleUpdate();
        },

        _eteruResolveFrames: function () {
            var frames = [];
            if (!getFrame(this._eteruNames[0])) {
                addFrames(this._eteruPlist, this._eteruAtlas);
            }
            for (var i = 0; i < this._eteruNames.length; i++) {
                var frame = getFrame(this._eteruNames[i]);
                if (!frame) {
                    throw new Error('EteruFlipbook: missing SpriteFrame "' + this._eteruNames[i] +
                        '". Load "' + this._eteruPlist + '" and "' + this._eteruAtlas +
                        '" before creating the node.');
                }
                frames.push(frame);
            }
            return frames;
        },

        _eteruApplyTime: function () {
            var last = this._eteruFrames.length - 1;
            var cursor = this._eteruLoop ?
                this._eteruTime / this._eteruDuration * this._eteruFrames.length :
                this._eteruTime / this._eteruDuration * last;
            var index = Math.min(Math.floor(cursor), last);
            if (index < 0) index = 0;
            if (index !== this._eteruFrameIndex) {
                this._eteruFrameIndex = index;
                this.sprite.setSpriteFrame(this._eteruFrames[index]);
            }
        },

        update: function (dt) {
            if (!this._eteruPlaying) return;
            this.seek(this._eteruTime + dt * this._eteruSpeed);
        },

        seek: function (seconds) {
            var value = Number(seconds);
            if (!isFinite(value)) throw new Error('EteruFlipbook: time must be finite.');
            if (this._eteruLoop) {
                value %= this._eteruDuration;
                if (value < 0) value += this._eteruDuration;
            } else {
                value = Math.max(0, Math.min(this._eteruDuration, value));
            }
            this._eteruTime = value;
            this._eteruApplyTime();
            return this;
        },

        play: function () { this._eteruPlaying = true; return this; },
        pause: function () { this._eteruPlaying = false; return this; },
        restart: function () { this.seek(0); this._eteruPlaying = true; return this; },

        setSpeed: function (value) {
            value = Number(value);
            if (!isFinite(value)) throw new Error('EteruFlipbook: speed must be finite.');
            this._eteruSpeed = value;
            return this;
        },

        setLoop: function (loop) {
            this._eteruLoop = !!loop;
            this.seek(this._eteruTime);
            return this;
        },

        getTime: function () { return this._eteruTime; },
        getDuration: function () { return this._eteruDuration; },
        getFrameIndex: function () { return this._eteruFrameIndex; },
        getFrameCount: function () { return this._eteruFrames.length; },
        isPlaying: function () { return this._eteruPlaying; },
        getSpeed: function () { return this._eteruSpeed; }
    });

    EteruFlipbook.DEFAULTS = DEFAULTS;

    EteruFlipbook.load = function (options, callback) {
        if (typeof callback !== 'function') {
            throw new Error('EteruFlipbook.load needs a callback(error, node).');
        }
        options = options || {};
        var config = {};
        for (var key in options) {
            if (Object.prototype.hasOwnProperty.call(options, key)) config[key] = options[key];
        }
        var plist = config.plist || DEFAULTS.plist;
        var atlas = config.atlas || DEFAULTS.atlas;
        return cc.loader.load([plist, atlas], function (error) {
            if (error) {
                callback(error);
                return;
            }
            try {
                addFrames(plist, atlas);
                callback(null, new EteruFlipbook(config));
            } catch (err) {
                callback(err);
            }
        });
    };

    cc.EteruFlipbook = EteruFlipbook;
    if (typeof module !== 'undefined' && module.exports) module.exports = EteruFlipbook;
})();
`
}

export function cocos(spec,context={}){
  const names=frameNames(spec,context)
  const title=spec.id===undefined||spec.id===null?'Creative composition':'#'+spec.id
  const duration=Number(spec.duration.toFixed(8))
  const side=spec.size-2*spec.pad
  const readme=`# Eteru-ThreeJS-VFX ${title} · Cocos2d-JS 3.16

This package targets the classic Cocos2d-JS 3.x JavaScript runtime (\`cc.*\`).
It uses SpriteFrames and a small cc.Node driver, so it works with the WebGL
and Canvas renderers without a custom shader.

## Install

1. Copy \`atlas.png\` from the ZIP root to \`res/atlas.png\`.
2. Copy \`Cocos/effect.plist\` to \`res/Cocos/effect.plist\`.
3. Copy \`Cocos/EteruFlipbook.js\` to \`src/EteruFlipbook.js\`, then add
   \`"src/EteruFlipbook.js"\` to \`jsList\` in \`project.json\` before your scene script.
4. Load and add the node. The helper loads and registers both resources for you:

\`\`\`js
cc.game.onStart = function () {
    cc.view.setDesignResolutionSize(960, 640, cc.ResolutionPolicy.SHOW_ALL);
    var scene = new cc.Scene();
    cc.director.runScene(scene);

    cc.EteruFlipbook.load({}, function (error, fx) {
        if (error) { cc.log(error); return; }
        fx.setPosition(cc.winSize.width / 2, cc.winSize.height / 2);
        scene.addChild(fx, 10);
    });
};
cc.game.run();
\`\`\`

The defaults include the \`res/\` prefix used by the Cocos2d-JS 3.16 native and
generic web templates, where \`cc.loader.resPath\` stays empty. If your project
sets a resource root with \`cc.loader.resPath\`, pass \`plist\` and \`atlas\`
options relative to that root instead (for example \`Cocos/effect.plist\` and
\`atlas.png\` when \`resPath = "res"\`).

If you already preload files with \`cc.LoaderScene.preload\`, add
\`"res/atlas.png"\` and \`"res/Cocos/effect.plist"\` to \`g_resources\`. After preload:

\`\`\`js
cc.spriteFrameCache.addSpriteFrames("res/Cocos/effect.plist", "res/atlas.png");
var fx = new cc.EteruFlipbook();
layer.addChild(fx);
\`\`\`

Native iOS, Android and desktop builds use the same JavaScript driver and the
same \`cc.SpriteFrame\` path. Include the two resource files in the packaged
\`res/\` directory; no shader or asset import step is needed. The driver accepts
both the \`cc.spriteFrameCache\` web aliases and the JSB \`cc.SpriteFrameCache\`
method names.

## Playback API

\`fx.play()\`, \`fx.pause()\`, \`fx.restart()\`, \`fx.seek(seconds)\`,
\`fx.setSpeed(scale)\`, \`fx.setLoop(boolean)\`, \`fx.getTime()\`,
\`fx.getFrameIndex()\`, \`fx.getFrameCount()\` and \`fx.isPlaying()\` are available.
\`fx.sprite\` is the child \`cc.Sprite\` if you need to change position, scale
or opacity. The node keeps its own clock, so every instance can play
independently. Call \`fx.removeFromParent()\` when the effect is finished.

The default clip lasts ${duration} seconds and contains ${spec.frames} frames.
It is a ${spec.loop?'seamless loop':'one-shot; the last frame is held at the end'}.
This SpriteFrame driver steps frames like the shared atlas and does not blend
adjacent frames. Use a shader target when temporal frame interpolation is needed.

## Texture and baked view

- Keep \`atlas.png\` at its original ${spec.columns*spec.size} × ${spec.rows*spec.size} px
  resolution and keep its straight RGBA colors unchanged. Cocos2d-JS 3.16's
  WebGL loader premultiplies straight-alpha images when uploading them, so do
  not premultiply the PNG yourself.
- The plist exposes only the inner ${side} × ${side} px of each
  ${spec.size} × ${spec.size} px tile. The ${spec.pad} px extruded gutter remains in the
  image to protect bilinear filtering; do not crop it or bypass the plist.
- All ${spec.frames} frames are ordered left-to-right and top-to-bottom from the
  top-left tile. A view of the effect, its camera, lighting, wind and geometry
  were baked into this 2D image. It does not recreate the original 3D simulation.
`
  const readmeZh=`# Eteru-ThreeJS-VFX ${title} · Cocos2d-JS 3.16 中文说明

本包用于经典 Cocos2d-JS 3.x 的 JavaScript 运行时（\`cc.*\`）。它使用
SpriteFrames 和一个小型 \`cc.Node\` 驱动，不需要自定义 shader；适用
native（iOS、Android、桌面 JSB）以及 WebGL / Canvas 构建。

本目标不是 Cocos Creator，也不使用 \`cc.assetManager\` 或 \`.effect\` 文件。

## 安装

1. 将 ZIP 根目录的 \`atlas.png\` 放到 \`res/atlas.png\`。
2. 将 \`Cocos/effect.plist\` 放到 \`res/Cocos/effect.plist\`。
3. 将 \`Cocos/EteruFlipbook.js\` 放到 \`src/EteruFlipbook.js\`，并在
   \`project.json\` 的 \`jsList\` 中加入 \`"src/EteruFlipbook.js"\`。
4. 打包 native 应用时，确认两个资源文件都进入了 \`res/\`。

然后让播放器加载并注册资源：

\`\`\`js
cc.EteruFlipbook.load({}, function (error, fx) {
    if (error) { cc.log(error); return; }
    fx.setPosition(cc.winSize.width / 2, cc.winSize.height / 2);
    layer.addChild(fx);
});
\`\`\`

默认路径是 \`res/Cocos/effect.plist\` 和 \`res/atlas.png\`，对应
Cocos2d-JS 3.16 native 模板的 \`res/\` 约定。如果你的项目设置了
\`cc.loader.resPath\`，不要重复 \`res/\` 前缀，按相对于 resPath 的路径传入：

\`\`\`js
cc.EteruFlipbook.load({
    plist: "Cocos/effect.plist",
    atlas: "atlas.png"
}, callback);
\`\`\`

## 已经使用 preload 的项目

把 \`"res/atlas.png"\` 和 \`"res/Cocos/effect.plist"\` 加入 \`g_resources\`。
预加载完成后：

\`\`\`js
cc.spriteFrameCache.addSpriteFrames("res/Cocos/effect.plist", "res/atlas.png");
var fx = new cc.EteruFlipbook();
layer.addChild(fx);
\`\`\`

驱动同时兼容 Web 的 \`cc.spriteFrameCache\` 和 JSB 的
\`cc.SpriteFrameCache\` 方法名。

## 播放控制

\`fx.play()\`、\`fx.pause()\`、\`fx.restart()\`、\`fx.seek(seconds)\`、
\`fx.setSpeed(scale)\`、\`fx.setLoop(boolean)\`、\`fx.getTime()\`、
\`fx.getFrameIndex()\`、\`fx.getFrameCount()\` 和 \`fx.isPlaying()\` 都可用。
\`fx.sprite\` 是内部的 \`cc.Sprite\` 子节点，可以继续修改位置、缩放或透明度。
每个节点维护自己的时钟，多个实例可以独立播放。特效结束后调用
\`fx.removeFromParent()\`。

默认片段时长 ${duration} 秒，共 ${spec.frames} 帧，${spec.loop?'循环播放':'单次播放，结束后停在最后一帧'}。
这个 SpriteFrame 驱动按时间逐帧切换，不做相邻帧的混合或插值。

## 纹理与烘焙视角

- 保持 \`atlas.png\` 的原始分辨率 ${spec.columns*spec.size} × ${spec.rows*spec.size} px，并保持
  straight alpha 不变。Cocos2d-JS 3.16 的 WebGL 加载会自动预乘 alpha，
  不要预先处理 PNG。
- plist 只暴露每个 ${spec.size} × ${spec.size} px 图块内侧的 ${side} × ${side} px。
  四周 ${spec.pad} px 的 gutter 仍保留在图集中，用于避免线性过滤时采样到相邻帧；
  不要裁剪图集，也不要绕过 plist 自己切图。
- 全部 ${spec.frames} 帧从左上角开始，按从左到右、从上到下排列。
  镜头、灯光、风、几何和运动已经烘焙成这张 2D 序列图，不会还原原项目的
  实时 3D 模拟。
`
  return [
    {name:'Cocos/effect.plist',data:spriteSheetPlist(spec,names)},
    {name:'Cocos/EteruFlipbook.js',data:player(spec,names)},
    {name:'Cocos/README.md',data:readme},
    {name:'Cocos/README.zh-CN.md',data:readmeZh}
  ]
}
