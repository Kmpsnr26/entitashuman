const {readFile}=require('node:fs/promises');
const path=require('node:path');

const types={
 '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
 '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
 '.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml',
 '.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2',
 '.wasm':'application/wasm'
};

async function readAppAsset(requestUrl,{root,avatarRoot,vendorAssets={}}){
 try{
  const url=new URL(requestUrl);
  const vendor=vendorAssets[url.pathname];
  if(vendor)return {body:await readFile(vendor.path),type:vendor.type};
  const humanale=url.pathname.startsWith('/humanale/');
  const assetPath=humanale?url.pathname.slice('/humanale'.length):url.pathname;
  const base=humanale?avatarRoot:root;
  const asset=path.resolve(base,'.'+decodeURIComponent(assetPath==='/'?'/index.html':assetPath));
  const type=types[path.extname(asset)];
  if(!asset.startsWith(base+path.sep)||!type)return null;
  return {body:await readFile(asset),type};
 }catch{return null;}
}

module.exports={readAppAsset};
