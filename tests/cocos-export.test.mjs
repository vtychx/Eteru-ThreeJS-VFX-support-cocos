import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {DOMParser} from 'linkedom'
import {byId} from '../src/catalog/collection.js'
import {layout,portFiles} from '../src/export/atlas.js'

function state(){
  return {...byId.get(4792),rate:1,energy:1,repeat:true,style:'ink',viewMode:'normal'}
}

function files(spec,source=state(),doc=null){
  const files=portFiles(source,spec,new Uint8Array(),'cocos','WebGL 2',doc)
  return Object.fromEntries(files.map(file=>[file.name,file.data]))
}

function parsePlist(xml){
  const document=new DOMParser().parseFromString(xml,'text/xml')
  assert.equal(document.documentElement.tagName,'plist')
  function value(node){
    const tag=node.tagName.toLowerCase()
    if(tag==='dict'){
      const out={}
      const children=[...node.children]
      assert.equal(children.length%2,0)
      for(let i=0;i<children.length;i+=2)out[children[i].textContent]=value(children[i+1])
      return out
    }
    if(tag==='string')return node.textContent
    if(tag==='integer')return Number(node.textContent)
    if(tag==='true')return true
    if(tag==='false')return false
    throw Error('Unexpected plist value '+tag)
  }
  return value(document.documentElement.children[0])
}

function harness(dialect='web'){
  function BaseNode(){
    this.children=[]
    this.updateScheduled=false
    this._super=function () {}
  }
  BaseNode.prototype.addChild=function(child){this.children.push(child);return child}
  BaseNode.prototype.scheduleUpdate=function(){this.updateScheduled=true}
  BaseNode.extend=function(proto){
    function Sub(options){BaseNode.call(this);proto.ctor.call(this,options)}
    Sub.prototype=Object.create(BaseNode.prototype)
    Object.assign(Sub.prototype,proto)
    return Sub
  }
  function Sprite(frame){this.spriteFrame=frame;this.children=[]}
  Sprite.prototype.setSpriteFrame=function(frame){this.spriteFrame=frame}

  const frames=new Map()
  const added=[],loads=[]
  function add(plist,atlas){
    added.push({plist,atlas})
    if(plist!=='res/Cocos/effect.plist')throw Error('Unexpected plist '+plist)
    for(let i=0;i<16;i++)frames.set('eteru_4792_'+String(i).padStart(3,'0')+'.png',{name:i})
  }
  const cache=dialect==='web'?{
    addSpriteFrames:add,
    getSpriteFrame:name=>frames.get(name)
  }:{
    addSpriteFramesWithFile:add,
    getSpriteFrameByName:name=>frames.get(name)
  }
  const cc={Node:BaseNode,Sprite}
  if(dialect==='web')cc.spriteFrameCache=cache
  else cc.SpriteFrameCache={getInstance:()=>cache}
  cc.loader={
    load(paths,callback){
      loads.push(paths.slice())
      Promise.resolve().then(()=>callback(null,paths.map(()=>null)))
      return 'pool'
    }
  }
  return {cc,frames,added,loads}
}

function install(html,dialect){
  const h=harness(dialect)
  vm.runInNewContext(html,{cc:h.cc})
  return {...h,Flipbook:h.cc.EteruFlipbook}
}

function loaded(Flipbook,options={}){
  return new Promise(resolve=>Flipbook.load(options,(error,node)=>resolve({error,node})))
}

test('Cocos export uses inner tile rects and keeps the 2 px gutter out of SpriteFrames',()=>{
  const s=state(),spec=layout(s,{columns:4,size:128,loop:true,interpolate:false})
  const entries=files(spec,s)
  const plist=parsePlist(entries['Cocos/effect.plist'])
  const names=Object.keys(plist.frames)
  assert.equal(names.length,16)
  assert.deepEqual(plist.metadata,{
    format:2,realTextureFileName:'atlas.png',size:'{512,512}',textureFileName:'atlas.png'
  })
  names.forEach((name,i)=>{
    assert.equal(name,'eteru_4792_'+String(i).padStart(3,'0')+'.png')
    const frame=plist.frames[name]
    assert.deepEqual(frame.offset,'{0,0}')
    assert.equal(frame.rotated,false)
    assert.equal(frame.sourceSize,'{124,124}')
    assert.equal(frame.sourceColorRect,'{{0,0},{124,124}}')
    assert.equal(frame.frame,'{{'+(i%4*128+2)+','+(Math.floor(i/4)*128+2)+'},{124,124}}')
  })
  // Every rect lies inside its tile, leaves two pixels on each side, and
  // stays away from the next tile; the plist never exposes the extrusion.
  const rects=names.map((name,i)=>{
    const [,x,y,w,h]=plist.frames[name].frame.match(/^\{\{(-?\d+),(-?\d+)\},\{(\d+),(\d+)\}\}$/).map(Number)
    assert.equal(x,i%4*128+2)
    assert.equal(y,Math.floor(i/4)*128+2)
    assert.equal(w,124)
    assert.equal(h,124)
    return {x,y,w,h}
  })
  for(const rect of rects){
    assert.equal(rect.x%128<=126,true)
    assert.equal(rect.x%128>=2,true)
    assert.equal(rect.y%128>=2,true)
  }
  assert.match(entries['Cocos/EteruFlipbook.js'],/new cc\.Sprite/)
  assert.match(entries['Cocos/README.md'],/Cocos2d-JS 3\.16/)
  assert.match(entries['Cocos/README.zh-CN.md'],/Cocos2d-JS 3\.16 中文说明/)
  assert.match(entries['Cocos/README.zh-CN.md'],/res\/Cocos\/effect\.plist/)
  assert.deepEqual(JSON.parse(entries['effect.json']).targets,['cocos'])
})

test('Cocos SpriteFrame driver loads, seeks, pauses, loops and holds its final frame',async()=>{
  const s=state(),spec=layout(s,{columns:4,size:128,loop:true,interpolate:false})
  const html=files(spec,s)['Cocos/EteruFlipbook.js']
  const web=install(html)
  assert.equal(web.Flipbook.DEFAULTS.duration,Number(spec.duration.toFixed(8)))
  assert.equal(web.Flipbook.DEFAULTS.loop,true)
  assert.equal(web.Flipbook.DEFAULTS.frames.length,16)
  assert.deepEqual(web.Flipbook.DEFAULTS.plist,'res/Cocos/effect.plist')
  assert.deepEqual(web.Flipbook.DEFAULTS.atlas,'res/atlas.png')

  const result=await loaded(web.Flipbook)
  assert.equal(result.error,null)
  const node=result.node
  assert.deepEqual([...web.loads[0]],['res/Cocos/effect.plist','res/atlas.png'])
  assert.deepEqual(JSON.parse(JSON.stringify(web.added)),[{plist:'res/Cocos/effect.plist',atlas:'res/atlas.png'}])
  assert.equal(node.updateScheduled,true)
  assert.equal(node.getFrameCount(),16)
  assert.equal(node.getFrameIndex(),0)
  assert.equal(node.sprite.spriteFrame.name,0)
  assert.equal(node.getDuration(),spec.duration)
  assert.equal(node.isPlaying(),true)

  node.seek(spec.duration/16*1.01)
  assert.equal(node.getFrameIndex(),1)
  node.seek(spec.duration*.99999)
  assert.equal(node.getFrameIndex(),15)
  node.seek(spec.duration)
  assert.equal(node.getTime(),0)
  assert.equal(node.getFrameIndex(),0)
  node.seek(-spec.duration/32)
  assert.equal(node.getFrameIndex(),15)
  node.seek(0).setSpeed(2).update(spec.duration/16*1.01)
  assert.equal(node.getFrameIndex(),2)
  node.pause()
  const paused=node.getTime()
  node.update(.5)
  assert.equal(node.getTime(),paused)
  node.restart()
  assert.equal(node.getTime(),0)
  assert.equal(node.isPlaying(),true)

  const once=await loaded(web.Flipbook,{loop:false})
  const shot=once.node
  shot.seek(spec.duration/2)
  assert.equal(shot.getFrameIndex(),7)
  shot.seek(spec.duration)
  assert.equal(shot.getTime(),spec.duration)
  assert.equal(shot.getFrameIndex(),15)
  shot.update(spec.duration)
  assert.equal(shot.getFrameIndex(),15)
  shot.restart().update(spec.duration)
  assert.equal(shot.getFrameIndex(),15)
  shot.seek(-10)
  assert.equal(shot.getTime(),0)
  assert.equal(shot.getFrameIndex(),0)
})

test('Cocos driver supports 3.16 JSB SpriteFrameCache aliases and reports failed loads',async()=>{
  const s=state(),spec=layout(s,{columns:4,size:128,loop:true,interpolate:false})
  const html=files(spec,s)['Cocos/EteruFlipbook.js']
  const native=install(html,'native')
  const result=await loaded(native.Flipbook)
  assert.equal(result.error,null)
  assert.equal(result.node.getFrameCount(),16)
  assert.deepEqual(JSON.parse(JSON.stringify(native.added)),[{plist:'res/Cocos/effect.plist',atlas:'res/atlas.png'}])
  assert.equal(result.node.sprite.spriteFrame.name,0)

  native.cc.loader.load=(paths,callback)=>{callback('offline')}
  const failed=await loaded(native.Flipbook)
  assert.equal(failed.node,undefined)
  assert.equal(failed.error,'offline')

  const missing=install(html)
  missing.cc.spriteFrameCache.addSpriteFrames=()=>{}
  missing.cc.loader.load=(paths,callback)=>callback(null)
  const empty=await loaded(missing.Flipbook)
  assert.match(String(empty.error),/missing SpriteFrame/)
})

test('creative Cocos frame names use a content fingerprint and do not collide in the shared cache',()=>{
  const s={...state(),id:undefined,short:'Fire Study'}
  const spec=layout(s,{columns:4,size:128})
  const a=files(spec,s,{name:'Fire Study',layers:[{use:4773}]})
  const b=files(spec,s,{name:'Fire Study',layers:[{use:4779}]})
  const namesA=Object.keys(parsePlist(a['Cocos/effect.plist']).frames)
  const namesB=Object.keys(parsePlist(b['Cocos/effect.plist']).frames)
  assert.equal(namesA[0].startsWith('eteru_fire-study_'),true)
  assert.equal(namesB[0].startsWith('eteru_fire-study_'),true)
  assert.notEqual(namesA[0],namesB[0])
  assert.equal(a['Cocos/EteruFlipbook.js'].includes('"'+namesA[0]+'"'),true)
  assert.equal(b['Cocos/EteruFlipbook.js'].includes('"'+namesB[0]+'"'),true)
})
