import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {businessStories} from '../src/businessImpact.ts'
const sources=JSON.parse(readFileSync(new URL('../src/demoSources.json',import.meta.url),'utf8'))
test('every business panel has concise copy and a bundled public source QR',()=>{
 assert.deepEqual(Object.keys(sources).sort(),Object.keys(businessStories).sort())
 for(const [id,source] of Object.entries(sources)){
   assert.equal(new URL(source.url).origin,'https://github.com')
   const svg=readFileSync(new URL(`../public/booth/source-qr/${id}.svg`,import.meta.url),'utf8')
   assert.match(svg,/<svg/);assert.match(svg,/<path/)
   const story=businessStories[id]
   assert.equal(story.bullets.length,3)
   assert.ok([story.headline,story.summary,story.detail,...story.bullets.map(b=>b.label+' '+b.text)].join(' ').split(/\s+/).length<100)
 }
})
