import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validFaceBoxes, selectedFaceBoxes} from '../src/photobooth/groupFaces.ts'

test('accepts valid face boxes and rejects malformed coordinates', () => {
 const boxes = [[.1,.2,.3,.5], [.6,.2,.8,.5]]
 assert.deepEqual(validFaceBoxes(boxes), boxes)
 assert.deepEqual(validFaceBoxes([[0,0,1,1], [0,0,0,1], [-1,0,1,1], [0,0,NaN,1]]), [[0,0,1,1]])
})
test('keeps only explicitly selected faces', () => {
 const boxes = [[.1,.2,.3,.5], [.6,.2,.8,.5]]
 assert.deepEqual(selectedFaceBoxes(boxes, new Set([1])), [boxes[1]])
 assert.deepEqual(selectedFaceBoxes(boxes, new Set()), [])
})

test('reference contains only chosen face crops when selection is partial', async () => {
 const {createFaceReference}=await import('../src/photobooth/groupFaces.ts')
 const draw=[]
 const canvas={width:0,height:0,getContext:()=>({fillRect(){},drawImage(...args){draw.push(args)}}),toDataURL:()=> 'reference'}
 const image={naturalWidth:1000,naturalHeight:1000}
 const boxes=[[.1,.2,.3,.5],[.6,.2,.8,.5]]
 assert.equal(createFaceReference(image,boxes,new Set([1]),canvas),'reference')
 assert.equal(draw.length,1)
 assert.deepEqual(draw[0].slice(1,5).map(Math.round),[600,200,200,300])
 assert.throws(()=>createFaceReference(image,boxes,new Set(),canvas))
})

test('masks overlapping unselected face areas from the reference', async () => {
 const {createFaceReference}=await import('../src/photobooth/groupFaces.ts')
 const masks=[]
 const canvas={width:0,height:0,getContext:()=>({fillRect(...r){masks.push(r)},drawImage(){}}),toDataURL:()=> 'reference'}
 createFaceReference({naturalWidth:1000,naturalHeight:1000},[[.1,.1,.5,.5],[.4,.3,.7,.6]],new Set([0]),canvas)
 assert.equal(masks.length,2)
 assert.ok(masks[1][2]>0 && masks[1][3]>0)
})

test('preselects prominent faces while retaining smaller faces for include all', async () => {
 const {prominentFaceIndexes} = await import('../src/photobooth/groupFaces.ts')
 const faces = [[0,0,.4,.4], [.5,.1,.82,.42], [.9,.1,.97,.17]]
 assert.deepEqual([...prominentFaceIndexes(faces)], [0,1])
 assert.deepEqual([...prominentFaceIndexes([])], [])
})


test('prefers camera-facing prominent faces and keeps uncertain faces selectable', async () => {
 const {prominentFaceIndexes} = await import('../src/photobooth/groupFaces.ts')
 const boxes = [[0,0,.4,.4], [.5,.1,.82,.42], [.9,.1,.97,.17]]
 assert.deepEqual([...prominentFaceIndexes(boxes, ['away','toward','uncertain'])], [1])
 assert.deepEqual([...prominentFaceIndexes(boxes, ['away','away','uncertain'])], [0,1])
 assert.deepEqual([...prominentFaceIndexes(boxes, ['uncertain','uncertain','uncertain'])], [0,1])
})
