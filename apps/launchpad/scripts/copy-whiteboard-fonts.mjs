import {cpSync,mkdirSync} from 'node:fs'
mkdirSync('dist/assets/excalidraw',{recursive:true})
cpSync('node_modules/@excalidraw/excalidraw/dist/prod/fonts','dist/assets/excalidraw/fonts',{recursive:true})
