import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const avatarPath = resolve(root, 'vendor/avatar.js')
const clientPath = resolve(root, 'src/client.js')
const outputPath = resolve(root, 'lib/client.js')
let avatar = await readFile(avatarPath, 'utf8')
avatar = avatar
  .replace('export class BinaryAvatar {', 'class BinaryAvatar {')
  .replace('new ResizeObserver(()=>this.resize()).observe(canvas);', 'this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(canvas);')
  .replace('requestAnimationFrame(time=>this.frame(time));', 'this.rafId=requestAnimationFrame(time=>this.frame(time));')
  .replace('requestAnimationFrame(next=>this.frame(next));', 'this.rafId=requestAnimationFrame(next=>this.frame(next));')
  .replace('\n resize(){', '\n dispose(){this.paused=true;if(this.rafId)cancelAnimationFrame(this.rafId);this.resizeObserver?.disconnect();}\n\n resize(){')
const client = await readFile(clientPath, 'utf8')
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
const bundle = 'window.__ModuleLoader__.load({ id: ' + JSON.stringify(pkg.name) + ', factory: (require) => {\n'
  + 'var module = { exports: {} }; var exports = module.exports;\n'
  + avatar + '\n' + client + '\nreturn module.exports; } });\n'
await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, bundle, 'utf8')
console.log('Built ' + outputPath + ' (' + bundle.length + ' bytes)')
