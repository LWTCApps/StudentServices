/* LWTC Student Services: Combine records (staff/records/).
   Turns one student's files into one PDF, entirely in this browser. Nothing is uploaded.
   Needs PDFLib (pdf-lib) and, for .docx files, mammoth; both are served by the Worker after an administrator uploads them.
   LWTCCombine.prepare(file)            -> Promise<item>  read and check one file (throws { message } if it can't be used)
   LWTCCombine.combine(items, opts)     -> Promise<{ bytes, pages }>  items in order; item.rotate (0/90/180/270)
   LWTCCombine.rotatePages(bytes, list) -> Promise<bytes>  turn chosen pages (1-based) a quarter turn clockwise
   LWTCCombine.docText(arrayBuffer)     -> text of a Word 97-2003 .doc (for tests) */
(function(){
  var PAGE_W=612,PAGE_H=792,MARGIN=54;            // US Letter, 0.75in margins for text documents
  var IMG_MARGIN=18,IMG_MAX=2400;                 // images: 0.25in margin, at most 2400px on the long side
  var KIND={pdf:'pdf',jpg:'image',jpeg:'image',png:'image',gif:'image',docx:'docx',doc:'doc',txt:'txt'};
  var MAX_FILE=50*1024*1024;

  function ext(name){var m=/\.([a-z0-9]+)$/i.exec(name||'');return m?m[1].toLowerCase():''}
  function fail(msg){var e=new Error(msg);e.message=msg;e.user=true;throw e}
  function readBuf(file){return file.arrayBuffer?file.arrayBuffer():new Promise(function(ok,no){var r=new FileReader();r.onload=function(){ok(r.result)};r.onerror=no;r.readAsArrayBuffer(file)})}
  function sniff(u8){
    if(u8[0]===0x25&&u8[1]===0x50&&u8[2]===0x44&&u8[3]===0x46)return 'pdf';
    if(u8[0]===0xFF&&u8[1]===0xD8)return 'jpg';
    if(u8[0]===0x89&&u8[1]===0x50&&u8[2]===0x4E&&u8[3]===0x47)return 'png';
    if(u8[0]===0x47&&u8[1]===0x49&&u8[2]===0x46)return 'gif';
    if(u8[0]===0x50&&u8[1]===0x4B)return 'zip';
    if(u8[0]===0xD0&&u8[1]===0xCF&&u8[2]===0x11&&u8[3]===0xE0)return 'cfb';
    return '';
  }

  /* ---------- reading each kind of file ---------- */
  function prepare(file){
    var e=ext(file.name),kind=KIND[e];
    if(!kind)return Promise.reject({message:'“'+file.name+'” isn’t a type that can be combined. Use PDF, JPG, PNG, GIF, Word (.docx or .doc) or text (.txt) files.'});
    if(file.size>MAX_FILE)return Promise.reject({message:'“'+file.name+'” is larger than 50 MB.'});
    if(!file.size)return Promise.reject({message:'“'+file.name+'” is empty.'});
    var item={file:file,name:file.name,size:file.size,kind:kind,rotate:0,pages:null,note:''};
    return readBuf(file).then(function(buf){
      var u8=new Uint8Array(buf),s=sniff(u8);item.buf=buf;
      if(kind==='pdf'){
        if(s!=='pdf')fail('“'+file.name+'” isn’t really a PDF.');
        return window.PDFLib.PDFDocument.load(buf,{updateMetadata:false}).then(function(d){item.pages=d.getPageCount();return item},function(err){
          if(/encrypt/i.test(String(err&&err.message)))fail('“'+file.name+'” is password-protected. Open it, remove the password (or print it to a new PDF), and add it again.');
          fail('“'+file.name+'” couldn’t be read as a PDF. It may be damaged.');
        });
      }
      if(kind==='image'){
        if(['jpg','png','gif'].indexOf(s)<0)fail('“'+file.name+'” isn’t really a '+e.toUpperCase()+' image.');
        return imageToJpeg(file).then(function(img){item.img=img;item.pages=1;item.thumb=img.url;if(s==='gif')item.note='GIF: the first frame is used.';return item});
      }
      if(kind==='txt'){item.text=decodeText(u8);item.pages=null;return item}
      if(kind==='docx'){
        if(s!=='zip')fail('“'+file.name+'” isn’t a Word .docx file. If it is an older Word file, its name should end in .doc.');
        if(!window.mammoth)fail('Word .docx files can’t be combined yet: the Word reader hasn’t been uploaded. Ask an administrator, or save the file as a PDF in Word and add the PDF.');
        return window.mammoth.convertToHtml({arrayBuffer:buf}).then(function(r){item.html=r.value;return item},function(){fail('“'+file.name+'” couldn’t be read. It may be damaged or password-protected.')});
      }
      if(kind==='doc'){
        if(s==='zip')fail('“'+file.name+'” is really a .docx file. Rename it to end in .docx and add it again.');
        if(s!=='cfb')fail('“'+file.name+'” isn’t a Word .doc file.');
        var t=docText(buf);if(t==null)fail('“'+file.name+'” couldn’t be read (it may be password-protected). Open it in Word and save it as a PDF instead.');
        item.text=t;item.note='Older Word file: its text is kept, but not its layout or pictures. For an exact copy, save it as a PDF in Word.';
        return item;
      }
    });
  }
  function decodeText(u8){
    if(u8[0]===0xFF&&u8[1]===0xFE)return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if(u8[0]===0xFE&&u8[1]===0xFF)return new TextDecoder('utf-16be').decode(u8.subarray(2));
    try{return new TextDecoder('utf-8',{fatal:true}).decode(u8).replace(/^﻿/,'')}catch(_){return new TextDecoder('windows-1252').decode(u8)}
  }
  /** Any image -> upright JPEG (phone photos carry their rotation in EXIF; drawing applies it), at most IMG_MAX px. */
  function imageToJpeg(file){
    var load=window.createImageBitmap?createImageBitmap(file,{imageOrientation:'from-image'}):new Promise(function(ok,no){var i=new Image();i.onload=function(){ok(i)};i.onerror=no;i.src=URL.createObjectURL(file)});
    return load.then(function(bm){
      var w=bm.width,h=bm.height,k=Math.min(1,IMG_MAX/Math.max(w,h));w=Math.max(1,Math.round(w*k));h=Math.max(1,Math.round(h*k));
      var c=document.createElement('canvas');c.width=w;c.height=h;var g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(bm,0,0,w,h);
      if(bm.close)bm.close();
      return new Promise(function(ok){c.toBlob(function(b){ok(b)},'image/jpeg',0.88)}).then(function(b){return b.arrayBuffer().then(function(ab){return {bytes:new Uint8Array(ab),w:w,h:h,url:URL.createObjectURL(b)}})});
    },function(){fail('“'+file.name+'” couldn’t be opened as an image. It may be damaged.')});
  }

  /* ---------- Word 97-2003 (.doc): the text of the main document ---------- */
  function docText(buf){
    try{
      var dv=new DataView(buf),u8=new Uint8Array(buf);
      if(dv.getUint32(0,true)!==0xE011CFD0)return null;
      var ss=1<<dv.getUint16(0x1E,true),mss=1<<dv.getUint16(0x20,true),dirStart=dv.getInt32(0x30,true),cutoff=dv.getUint32(0x38,true),
          miniFatStart=dv.getInt32(0x3C,true),difatStart=dv.getInt32(0x44,true),nDifat=dv.getUint32(0x48,true);
      var off=function(s){return (s+1)*ss};
      var difat=[];for(var i=0;i<109;i++){var v=dv.getInt32(0x4C+i*4,true);if(v>=0)difat.push(v)}
      for(var d=difatStart,n=0;d>=0&&n<nDifat&&n<10000;n++){for(var j=0;j<ss/4-1;j++){var x=dv.getInt32(off(d)+j*4,true);if(x>=0)difat.push(x)}d=dv.getInt32(off(d)+ss-4,true)}
      var fat=[];difat.forEach(function(s){for(var k=0;k<ss/4;k++)fat.push(dv.getInt32(off(s)+k*4,true))});
      var chain=function(start,table,max){var out=[],s=start,g=0;while(s>=0&&g++<1e6&&out.length<(max||1e7)){out.push(s);s=table[s];if(s===undefined)break}return out};
      var big=function(start,size){var secs=chain(start,fat),r=new Uint8Array(secs.length*ss);secs.forEach(function(s,k){r.set(u8.subarray(off(s),off(s)+ss),k*ss)});return size!=null?r.subarray(0,size):r};
      var dir=big(dirStart),entries=[];
      for(var p=0;p+128<=dir.length;p+=128){var nl=dir[p+0x40]|(dir[p+0x41]<<8);var name='';for(var q=0;q<nl-2;q+=2)name+=String.fromCharCode(dir[p+q]|(dir[p+q+1]<<8));
        entries.push({name:name,type:dir[p+0x42],start:dir[p+0x74]|(dir[p+0x75]<<8)|(dir[p+0x76]<<16)|(dir[p+0x77]<<24),size:(dir[p+0x78]|(dir[p+0x79]<<8)|(dir[p+0x7A]<<16)|(dir[p+0x7B]<<24))>>>0})}
      var rootE=entries[0],miniStream=big(rootE.start,rootE.size),miniFat=[];
      if(miniFatStart>=0){var mf=big(miniFatStart),mfv=new DataView(mf.buffer,mf.byteOffset,mf.byteLength);for(var t=0;t+4<=mf.length;t+=4)miniFat.push(mfv.getInt32(t,true))}
      var stream=function(nm){var e=entries.filter(function(x){return x.name===nm&&x.type===2})[0];if(!e)return null;
        if(e.size<cutoff){var secs=chain(e.start,miniFat),r=new Uint8Array(secs.length*mss);secs.forEach(function(s,k){r.set(miniStream.subarray(s*mss,s*mss+mss),k*mss)});return r.subarray(0,e.size)}
        return big(e.start,e.size)};
      var wd=stream('WordDocument');if(!wd)return null;
      var w=new DataView(wd.buffer,wd.byteOffset,wd.byteLength);
      if(w.getUint16(0,true)!==0xA5EC)return null;
      var flags=w.getUint16(0x0A,true);if(flags&0x0100)return null;                     // fEncrypted
      var tbl=stream(flags&0x0200?'1Table':'0Table');if(!tbl)return null;
      var ccpText=w.getInt32(0x4C,true),fcClx=w.getUint32(0x01A2,true),lcbClx=w.getUint32(0x01A6,true);
      var tv=new DataView(tbl.buffer,tbl.byteOffset,tbl.byteLength),pos=fcClx,end=fcClx+lcbClx;
      while(pos<end&&tbl[pos]===0x01){pos+=3+tv.getInt16(pos+1,true)}              // skip Prc (formatting)
      if(tbl[pos]!==0x02)return null;
      var lcb=tv.getUint32(pos+1,true),plc=pos+5,np=(lcb-4)/12,txt='';
      for(var k2=0;k2<np&&txt.length<ccpText;k2++){
        var cp0=tv.getInt32(plc+k2*4,true),cp1=tv.getInt32(plc+(k2+1)*4,true),pcd=plc+(np+1)*4+k2*8,fc=tv.getUint32(pcd+2,true);
        var count=Math.min(cp1-cp0,ccpText-txt.length);
        if(fc&0x40000000){var b0=(fc&0x3FFFFFFF)/2;txt+=new TextDecoder('windows-1252').decode(wd.subarray(b0,b0+count))}
        else{txt+=new TextDecoder('utf-16le').decode(wd.subarray(fc,fc+count*2))}
      }
      // fields: keep the shown result, drop the code; then Word's special characters
      txt=txt.replace(/\x13[^\x13\x14\x15]*\x14([^\x13\x15]*)\x15/g,'$1').replace(/\x13[^\x15]*\x15/g,'');
      return txt.replace(/\x07\x07/g,'\n').replace(/\x07/g,'\t').replace(/\x0B/g,'\n').replace(/\x0C/g,'\n\f\n').replace(/\r/g,'\n').replace(/[\x00-\x08\x0E-\x1F]/g,'').replace(/\n{3,}/g,'\n\n').trim();
    }catch(_){return null}
  }

  /* ---------- text layout with the standard PDF fonts ---------- */
  function Flow(doc,fonts){this.doc=doc;this.f=fonts;this.page=null;this.y=0;this.count=0}
  Flow.prototype.newPage=function(){this.page=this.doc.addPage([PAGE_W,PAGE_H]);this.y=PAGE_H-MARGIN;this.count++};
  Flow.prototype.room=function(h){if(!this.page||this.y-h<MARGIN)this.newPage()};
  // characters the standard fonts can't draw become close equivalents (or "?")
  var SUBS={'‐':'-','‑':'-','‒':'-','―':'-','−':'-',' ':' ',' ':' ',' ':' ',' ':' ','​':'','﻿':'','→':'->','←':'<-','≤':'<=','≥':'>=','✓':'v','✔':'v','●':'•','▪':'•','◦':'-','':'•'};
  var okCache={};
  function safe(font,s){
    s=String(s||'').replace(/\t/g,'    ');var out='',chars=Array.from(s);   // whole characters, so an emoji becomes one "?"
    for(var i=0;i<chars.length;i++){var ch=chars[i];if(SUBS[ch]!==undefined){out+=SUBS[ch];continue}
      var key=font.name+'|'+ch;if(okCache[key]===undefined){try{font.encodeText(ch);okCache[key]=true}catch(_){okCache[key]=false}}
      out+=okCache[key]?ch:'?'}
    return out;
  }
  function fontFor(F,r){return r.mono?F.mono:r.bold&&r.italic?F.bi:r.bold?F.b:r.italic?F.i:F.r}
  /** runs [{text,bold,italic,mono}] -> wrapped lines of segments, each fitting width */
  function wrap(F,runs,size,width){
    var lines=[],line=[],lw=0;
    function push(){lines.push(line);line=[];lw=0}
    runs.forEach(function(r){
      var font=fontFor(F,r),parts=String(r.text).split(/(\n)/);
      parts.forEach(function(part){
        if(part==='\n'){push();return}
        part.split(/(\s+)/).forEach(function(tok){
          if(!tok)return;var t=safe(font,tok),wd=font.widthOfTextAtSize(t,size);
          if(/^\s+$/.test(tok)){if(!line.length)return;line.push({t:' ',font:font,w:font.widthOfTextAtSize(' ',size)});lw+=line[line.length-1].w;return}
          if(lw+wd>width&&line.length){while(line.length&&line[line.length-1].t===' '){lw-=line.pop().w}push()}
          while(wd>width){ // a single word longer than the line: cut it
            var cut=t.length;while(cut>1&&font.widthOfTextAtSize(t.slice(0,cut),size)>width)cut--;
            line.push({t:t.slice(0,cut),font:font,w:font.widthOfTextAtSize(t.slice(0,cut),size)});push();t=t.slice(cut);wd=font.widthOfTextAtSize(t,size)}
          line.push({t:t,font:font,w:wd});lw+=wd;
        });
      });
    });
    if(line.length||!lines.length)push();
    return lines;
  }
  Flow.prototype.para=function(runs,o){
    o=o||{};var size=o.size||10.5,lh=size*1.32,x0=MARGIN+(o.indent||0),width=PAGE_W-MARGIN-x0;
    if(o.bullet)width-=14;
    var lines=wrap(this.f,runs,size,width),self=this;
    if(o.before)this.y-=o.before;
    lines.forEach(function(line,li){
      self.room(lh);
      var x=x0+(o.bullet?14:0);
      if(o.bullet&&li===0)self.page.drawText(safe(self.f.r,o.bullet),{x:x0,y:self.y-size,size:size,font:self.f.r});
      line.forEach(function(seg){if(seg.t!==' ')self.page.drawText(seg.t,{x:x,y:self.y-size,size:size,font:seg.font});x+=seg.w});
      self.y-=lh;
    });
    this.y-=o.after==null?size*0.6:o.after;
  };
  Flow.prototype.image=function(img){
    var self=this;return this.doc.embedJpg(img.bytes).then(function(im){
      var maxW=PAGE_W-2*MARGIN,maxH=PAGE_H-2*MARGIN,k=Math.min(1,maxW/im.width,maxH/im.height,0.75);   // 0.75: 96 dpi pictures at their real size
      var w=im.width*k,h=im.height*k;self.room(h+6);self.page.drawImage(im,{x:MARGIN,y:self.y-h,width:w,height:h});self.y-=h+8;
    });
  };
  Flow.prototype.table=function(rows){
    var self=this,F=this.f,cols=Math.max.apply(null,rows.map(function(r){return r.length}).concat([1])),avail=PAGE_W-2*MARGIN,cw=avail/cols,size=9,lh=size*1.3,pad=4;
    rows.forEach(function(r){
      var cells=[];for(var c=0;c<cols;c++)cells.push(wrap(F,(r[c]&&r[c].runs)||[{text:''}],size,cw-2*pad));
      var h=Math.max.apply(null,cells.map(function(l){return l.length}))*lh+2*pad;
      self.room(Math.min(h,PAGE_H-2*MARGIN));
      cells.forEach(function(lines,c){
        var x=MARGIN+c*cw;self.page.drawRectangle({x:x,y:self.y-h,width:cw,height:h,borderColor:window.PDFLib.rgb(0.55,0.55,0.55),borderWidth:0.6,color:r[c]&&r[c].head?window.PDFLib.rgb(0.94,0.93,0.92):undefined});
        lines.forEach(function(line,li){var xx=x+pad;line.forEach(function(seg){if(seg.t!==' ')self.page.drawText(seg.t,{x:xx,y:self.y-pad-size-li*lh,size:size,font:seg.font});xx+=seg.w})});
      });
      self.y-=h;
    });
    this.y-=8;
  };

  /* mammoth's HTML -> blocks */
  function runsOf(node,st,imgs){
    var out=[];
    (function walk(n,s){
      if(n.nodeType===3){out.push({text:n.nodeValue.replace(/\s+/g,' '),bold:s.b,italic:s.i});return}
      if(n.nodeType!==1)return;var t=n.tagName.toLowerCase();
      if(t==='br'){out.push({text:'\n',bold:s.b,italic:s.i});return}
      if(t==='img'){if(imgs)imgs.push(n.getAttribute('src')||'');return}
      if(t==='ul'||t==='ol'||t==='table')return;                    // handled as their own blocks
      var ns={b:s.b||t==='strong'||t==='b'||/^h[1-6]$/.test(t)||t==='th',i:s.i||t==='em'||t==='i'};
      for(var c=n.firstChild;c;c=c.nextSibling)walk(c,ns);
    })(node,st||{b:false,i:false});
    if(out.length){out[0].text=out[0].text.replace(/^ +/,'');out[out.length-1].text=out[out.length-1].text.replace(/ +$/,'')}
    return out;
  }
  function dataUriToFile(src){var m=/^data:([^;]+);base64,(.*)$/.exec(src||'');if(!m)return null;var bin=atob(m[2]),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new Blob([u],{type:m[1]})}
  function renderHtml(flow,html){
    var doc=new DOMParser().parseFromString('<div>'+html+'</div>','text/html'),rootEl=doc.body.firstChild,chain=Promise.resolve();
    var SIZES={h1:17,h2:15,h3:13,h4:12,h5:11,h6:11};
    function images(list){list.forEach(function(src){var b=dataUriToFile(src);if(!b)return;chain=chain.then(function(){return imageToJpeg(b).then(function(img){return flow.image(img)},function(){})})})}
    function list(el,depth,ordered){
      var n=0;
      for(var li=el.firstElementChild;li;li=li.nextElementSibling){
        if(li.tagName.toLowerCase()!=='li')continue;n++;
        (function(li,n){var imgs=[];var r=runsOf(li,null,imgs);chain=chain.then(function(){flow.para(r,{indent:depth*16,bullet:ordered?n+'.':'•',after:2})});images(imgs);})(li,n);
        [].forEach.call(li.children,function(c){var t=c.tagName.toLowerCase();if(t==='ul'||t==='ol')list(c,depth+1,t==='ol')});
      }
      chain=chain.then(function(){flow.y-=4});
    }
    function block(el){
      var t=el.tagName.toLowerCase();
      if(t==='ul'||t==='ol'){list(el,0,t==='ol');return}
      if(t==='table'){
        var rows=[];[].forEach.call(el.querySelectorAll('tr'),function(tr){var r=[];[].forEach.call(tr.children,function(td){r.push({runs:runsOf(td),head:td.tagName.toLowerCase()==='th'})});rows.push(r)});
        chain=chain.then(function(){flow.table(rows)});return;
      }
      var imgs=[],r=runsOf(el,null,imgs),h=SIZES[t];
      if(r.some(function(x){return x.text.trim()}))chain=chain.then(function(){flow.para(r,h?{size:h,before:6,after:5}:{})});
      images(imgs);
    }
    for(var el=rootEl.firstElementChild;el;el=el.nextElementSibling)block(el);
    return chain;
  }
  function renderText(flow,text,mono){
    String(text||'').replace(/\r\n?/g,'\n').split('\f').forEach(function(part,i){
      if(i>0)flow.newPage();
      part.split('\n').forEach(function(line){flow.para([{text:line,mono:mono}],{size:mono?9.5:10.5,after:mono?0:3})});
    });
  }

  /* ---------- putting it together ---------- */
  function combine(items,opts){
    var L=window.PDFLib,out;opts=opts||{};
    return L.PDFDocument.create().then(function(d){
      out=d;
      out.setTitle(opts.title||'Combined records',{showInWindowTitleBar:true});out.setProducer('LWTC Student Services');out.setCreator('LWTC Student Services · Combine records');
      out.setSubject('');out.setKeywords([]);out.setAuthor('');
      return Promise.all([L.StandardFonts.Helvetica,L.StandardFonts.HelveticaBold,L.StandardFonts.HelveticaOblique,L.StandardFonts.HelveticaBoldOblique,L.StandardFonts.Courier].map(function(f){return out.embedFont(f)}));
    }).then(function(fs){
      var F={r:fs[0],b:fs[1],i:fs[2],bi:fs[3],mono:fs[4]},chain=Promise.resolve();
      items.forEach(function(it,idx){
        chain=chain.then(function(){
          var first=out.getPageCount();
          if(opts.progress)opts.progress(idx,items.length,it.name);
          var step;
          if(it.kind==='pdf')step=L.PDFDocument.load(it.buf,{updateMetadata:false}).then(function(src){return out.copyPages(src,src.getPageIndices())}).then(function(pages){pages.forEach(function(p){out.addPage(p)})});
          else if(it.kind==='image')step=out.embedJpg(it.img.bytes).then(function(im){
            var land=im.width>im.height,w=land?PAGE_H:PAGE_W,h=land?PAGE_W:PAGE_H,k=Math.min((w-2*IMG_MARGIN)/im.width,(h-2*IMG_MARGIN)/im.height),dw=im.width*k,dh=im.height*k;
            var pg=out.addPage([w,h]);pg.drawImage(im,{x:(w-dw)/2,y:(h-dh)/2,width:dw,height:dh});
          });
          else{var fl=new Flow(out,F);step=(it.kind==='docx'?renderHtml(fl,it.html):Promise.resolve(renderText(fl,it.text,it.kind==='txt'))).then(function(){if(!fl.count)fl.newPage()})}
          return step.then(function(){
            var rot=((it.rotate||0)%360+360)%360;
            if(rot)for(var n=first;n<out.getPageCount();n++){var p=out.getPage(n);p.setRotation(L.degrees((p.getRotation().angle+rot)%360))}
            it.outPages=out.getPageCount()-first;
          },function(err){var e=new Error('“'+it.name+'” couldn’t be added: '+(err&&err.message||'unknown problem'));e.user=true;throw e});
        });
      });
      return chain;
    }).then(function(){return out.save({useObjectStreams:true})}).then(function(bytes){return {bytes:bytes,pages:out.getPageCount()}});
  }
  function rotatePages(bytes,list){
    var L=window.PDFLib;return L.PDFDocument.load(bytes).then(function(d){
      list.forEach(function(n){if(n>=1&&n<=d.getPageCount()){var p=d.getPage(n-1);p.setRotation(L.degrees((p.getRotation().angle+90)%360))}});
      return d.save({useObjectStreams:true});
    });
  }
  window.LWTCCombine={prepare:prepare,combine:combine,rotatePages:rotatePages,docText:docText,kinds:KIND};
})();
