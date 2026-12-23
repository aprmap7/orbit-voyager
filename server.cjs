const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'dist');
const port = Number(process.env.PORT || process.argv[2] || 4317);
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
mime['.glb']='model/gltf-binary';mime['.jpg']='image/jpeg';mime['.webp']='image/webp';
const server = http.createServer((req,res) => {
  let name;
  try { name=decodeURIComponent(new URL(req.url,'http://localhost/').pathname); }
  catch { res.writeHead(400).end(); return; }
  const file = path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep) || !mime[path.extname(file)] || !['GET','HEAD'].includes(req.method)){
    res.writeHead(404).end(); return;
  }
  fs.stat(file,(err,stat) => {
    if(err || !stat.isFile()) { res.writeHead(404).end();return; }
    const headers={'Content-Type':mime[path.extname(file)],'Content-Length':stat.size,
      'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Last-Modified':stat.mtime.toUTCString()};
    if(req.headers['if-modified-since']===headers['Last-Modified']) {res.writeHead(304).end();return;}
    res.writeHead(200,headers);
    if(req.method==='HEAD')res.end();
    else fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  });
});
server.on('error',err=>{
  console.error(err.code==='EADDRINUSE'?'포트 사용 중입니다. 다른 포트로 시작하려면 node server.cjs 4318 를 실행하세요.':err.message);
  process.exitCode=1;
});
server.listen(port,'127.0.0.1',()=>console.log('ORBIT VOYAGER  http://127.0.0.1:'+server.address().port+'/'));

